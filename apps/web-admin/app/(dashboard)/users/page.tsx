"use client";

import { useEffect, useState, useMemo } from "react";
import { fetchApi } from "@/lib/api";
import { ProtoTable, Td } from "@/components/PrototypeUI";
import {
  Search, Grid, List, Plus, Users, X, Activity, UserPlus,
  Building2, ShieldCheck, Phone, RefreshCw, Edit3, Mail
} from "lucide-react";

const ROLE_OPTIONS = [
  "Tenant Admin",
  "Director/Operations Head",
  "Branch Manager",
  "Branch Supervisor",
  "Logistics Executive",
  "Finance Executive",
  "Dispatcher",
];

const DEFAULT_FORM = {
  id: 0,
  name: "",
  email: "",
  phone: "",
  password: "",
  role: "Branch Supervisor",
  branchId: "" as string | number,
};

export default function UsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [branchFilter, setBranchFilter] = useState<string>("ALL");

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [formData, setFormData] = useState(DEFAULT_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadUsers = async () => {
    setLoading(true);
    try {
      const [userData, branchData] = await Promise.all([
        fetchApi("/Users"),
        fetchApi("/Branches").catch(() => []),
      ]);
      setUsers(Array.isArray(userData) ? userData : []);
      setBranches(Array.isArray(branchData) ? branchData : []);
    } catch (error) {
      console.error("Failed to fetch users:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const metrics = useMemo(() => {
    const admins = users.filter((u) =>
      ["Tenant Admin", "Admin", "Platform Admin", "Director/Operations Head"].includes(u.role)
    ).length;
    const branchManagers = users.filter((u) =>
      ["Branch Manager", "Branch Supervisor"].includes(u.role)
    ).length;
    const executives = users.length - admins - branchManagers;
    return {
      total: users.length,
      admins,
      branchManagers,
      executives: Math.max(0, executives),
      branchesCount: branches.length,
    };
  }, [users, branches]);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (branchFilter !== "ALL") {
        if (branchFilter === "GLOBAL" && u.branchId) return false;
        if (branchFilter !== "GLOBAL" && String(u.branchId) !== branchFilter) return false;
      }

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        u.name?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.phone?.toLowerCase().includes(q) ||
        u.role?.toLowerCase().includes(q) ||
        u.branchName?.toLowerCase().includes(q) ||
        u.id?.toString().includes(q)
      );
    });
  }, [users, branchFilter, searchQuery]);

  const handleOpenCreate = () => {
    setFormData(DEFAULT_FORM);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (u: any) => {
    setFormData({
      id: u.id,
      name: u.name || "",
      email: u.email || "",
      phone: u.phone || "",
      password: "",
      role: u.role || "Branch Supervisor",
      branchId: u.branchId ? String(u.branchId) : "",
    });
    setIsFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const numericBranchId = formData.branchId ? Number(formData.branchId) : null;

      if (formData.id > 0) {
        await fetchApi(`/Users/${formData.id}`, {
          method: "PUT",
          body: JSON.stringify({
            name: formData.name.trim(),
            phone: formData.phone.trim(),
            role: formData.role,
            branchId: numericBranchId ?? 0,
            ...(formData.password.trim() ? { password: formData.password } : {}),
          }),
        });
      } else {
        if (!formData.password.trim()) {
          alert("Password is required for creating a new user.");
          setIsSubmitting(false);
          return;
        }
        await fetchApi("/Users", {
          method: "POST",
          body: JSON.stringify({
            name: formData.name.trim(),
            email: formData.email.trim(),
            phone: formData.phone.trim() || null,
            password: formData.password,
            role: formData.role,
            branchId: numericBranchId,
          }),
        });
      }

      setFormData(DEFAULT_FORM);
      setIsFormOpen(false);
      await loadUsers();
    } catch (error: any) {
      console.error("Failed to save user:", error);
      alert(error?.message || "Failed to save user");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to remove this user?")) return;
    try {
      await fetchApi(`/Users/${id}`, { method: "DELETE" });
      loadUsers();
    } catch (error: any) {
      alert(error?.message || "Failed to delete user");
    }
  };

  const getRoleBadge = (role: string) => {
    const isAdmin = ["Tenant Admin", "Admin", "Platform Admin", "Director/Operations Head"].includes(role);
    const isMgr = ["Branch Manager", "Branch Supervisor"].includes(role);
    return (
      <span
        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
          isAdmin
            ? "bg-purple-50 text-purple-700 border-purple-200"
            : isMgr
            ? "bg-blue-50 text-blue-700 border-blue-200"
            : "bg-slate-100 text-slate-700 border-slate-200"
        }`}
      >
        {role}
      </span>
    );
  };

  return (
    <div className="max-w-[1600px] mx-auto pb-10 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Team & Branch Users
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
              RBAC & Access
            </span>
          </div>
          <p className="text-xs sm:text-sm font-medium text-slate-500 mt-1">
            Manage team roles, branch isolation assignments, and login access.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={loadUsers}
            title="Refresh Users"
            className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-600 hover:text-blue-600 hover:bg-slate-50 transition-colors shadow-xs"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-blue-600" : ""}`} />
          </button>

          <button
            onClick={handleOpenCreate}
            className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-4 sm:px-5 py-2.5 rounded-xl shadow-[0_4px_14px_rgba(37,99,235,0.25)] transition-all flex items-center justify-center gap-2 text-xs sm:text-sm"
          >
            <Plus className="w-4 h-4" />
            Add User
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Total Team</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-slate-900">{metrics.total}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Active user accounts</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Global Admins</span>
            <ShieldCheck className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl font-black text-purple-700">{metrics.admins}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Cross-branch visibility</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Branch Managers</span>
            <Building2 className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-blue-700">{metrics.branchManagers}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Branch leads & supervisors</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Ops & Finance Staff</span>
            <UserPlus className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-600">{metrics.executives}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Across {metrics.branchesCount} branches</div>
        </div>
      </div>

      {/* Filter Chips & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <button
            onClick={() => setBranchFilter("ALL")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
              branchFilter === "ALL"
                ? "bg-slate-900 text-white shadow-xs"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            }`}
          >
            All Team ({users.length})
          </button>

          <button
            onClick={() => setBranchFilter("GLOBAL")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
              branchFilter === "GLOBAL"
                ? "bg-purple-600 text-white shadow-xs"
                : "bg-white text-purple-700 border border-purple-200 hover:bg-purple-50"
            }`}
          >
            Global / All Branches
          </button>

          {branches.map((b) => (
            <button
              key={b.id}
              onClick={() => setBranchFilter(String(b.id))}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
                branchFilter === String(b.id)
                  ? "bg-blue-600 text-white shadow-xs"
                  : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              {b.name} {b.code ? `(${b.code})` : ""}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200/60 p-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center px-3 gap-2 flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              placeholder="Search name, email, role, branch..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-transparent border-none focus:outline-none text-xs sm:text-sm text-slate-700 font-medium placeholder:text-slate-400 py-1.5"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-full hover:bg-slate-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => setViewMode("grid")}
              className={`p-1.5 rounded-lg border transition-colors ${
                viewMode === "grid"
                  ? "bg-blue-50 text-blue-700 border-blue-100"
                  : "text-slate-400 border-transparent hover:bg-slate-50"
              }`}
              title="Grid View"
            >
              <Grid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode("list")}
              className={`p-1.5 rounded-lg border transition-colors ${
                viewMode === "list"
                  ? "bg-blue-50 text-blue-700 border-blue-100"
                  : "text-slate-400 border-transparent hover:bg-slate-50"
              }`}
              title="Table View"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {loading ? (
        <div className="flex justify-center p-16">
          <Activity className="animate-spin text-blue-600 w-8 h-8" />
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-16 flex flex-col items-center justify-center text-center">
          <div className="w-16 h-16 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mb-4">
            <UserPlus className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-slate-900 mb-1">
            {searchQuery ? "No matching users found" : "No users in this branch"}
          </h3>
          <p className="text-slate-500 text-xs sm:text-sm mb-6 max-w-sm">
            {searchQuery
              ? `No team members matched "${searchQuery}".`
              : "Invite a new team member or clear your branch filter."}
          </p>
          <button
            onClick={handleOpenCreate}
            className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-5 py-2.5 rounded-xl shadow-sm transition-all flex items-center gap-2 text-xs"
          >
            <Plus className="w-4 h-4" /> Add User
          </button>
        </div>
      ) : viewMode === "list" ? (
        <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200/50 overflow-hidden">
          <ProtoTable headers={["USER", "CONTACT", "ROLE", "BRANCH SCOPE", "ACTIONS"]}>
            {filteredUsers.map((user) => (
              <tr
                key={user.id}
                onClick={() => handleOpenEdit(user)}
                className="hover:bg-slate-50 transition-colors cursor-pointer group border-b border-slate-100 last:border-0"
              >
                <Td>
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-700 font-bold text-xs flex items-center justify-center uppercase shrink-0">
                      {user.name?.charAt(0) || "U"}
                    </div>
                    <div>
                      <div className="font-bold text-slate-900 text-sm">{user.name}</div>
                      <div className="text-[11px] font-mono text-slate-400">USR-{user.id}</div>
                    </div>
                  </div>
                </Td>
                <Td>
                  <div className="text-xs font-medium text-slate-700">{user.email}</div>
                  {user.phone && (
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">{user.phone}</div>
                  )}
                </Td>
                <Td>{getRoleBadge(user.role)}</Td>
                <Td>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                    {user.branchName || "All Branches (Head Office)"}
                  </span>
                </Td>
                <Td>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenEdit(user);
                      }}
                      className="text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg"
                    >
                      Edit
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(user.id);
                      }}
                      className="text-slate-400 hover:text-red-500 text-xs font-medium px-2 py-1 rounded-lg hover:bg-red-50 transition-colors"
                    >
                      Remove
                    </button>
                  </div>
                </Td>
              </tr>
            ))}
          </ProtoTable>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filteredUsers.map((user) => (
            <div
              key={user.id}
              onClick={() => handleOpenEdit(user)}
              className="bg-white border border-slate-200 rounded-2xl p-5 hover:shadow-md transition-all cursor-pointer group flex flex-col justify-between"
            >
              <div>
                <div className="flex justify-between items-start mb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center text-blue-700 font-bold uppercase">
                      {user.name?.charAt(0) || "U"}
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-base">{user.name}</h3>
                      <p className="text-[11px] font-mono text-slate-400">USR-{user.id}</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 text-xs text-slate-600 mt-3">
                  <div className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{user.email}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-mono">{user.phone || "No phone"}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate font-semibold text-slate-800">
                      {user.branchName || "All Branches (Head Office)"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between mt-4">
                {getRoleBadge(user.role)}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(user.id);
                  }}
                  className="text-slate-400 hover:text-red-500 p-1.5 rounded-lg hover:bg-red-50 transition-colors"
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
          <div
            className="absolute inset-0 bg-slate-900/20 backdrop-blur-sm transition-opacity"
            onClick={() => setIsFormOpen(false)}
          />

          <div className="relative w-full sm:max-w-md bg-white h-full shadow-2xl flex flex-col border-l border-slate-200">
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div>
                <h3 className="font-bold text-lg text-slate-900 tracking-tight flex items-center gap-2">
                  {formData.id > 0 ? <Edit3 className="w-4 h-4 text-blue-600" /> : <UserPlus className="w-4 h-4 text-blue-600" />}
                  {formData.id > 0 ? "Edit Team User" : "Add New Team User"}
                </h3>
                <p className="text-xs font-medium text-slate-500 mt-0.5">
                  Configure role permissions and branch scope.
                </p>
              </div>
              <button
                onClick={() => setIsFormOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-xl transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              <form id="userForm" onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">
                    Full Name *
                  </label>
                  <input
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm bg-slate-50 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                    placeholder="e.g. Suresh Gowda"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">
                    Email Address *
                  </label>
                  <input
                    required
                    type="email"
                    disabled={formData.id > 0}
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm bg-slate-50 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 disabled:opacity-60"
                    placeholder="user@company.com"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">
                    Mobile Phone
                  </label>
                  <input
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm bg-slate-50 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                    placeholder="e.g. 9876543210"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">
                    {formData.id > 0 ? "New Password (leave blank to keep current)" : "Login Password *"}
                  </label>
                  <input
                    required={formData.id === 0}
                    type="password"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm bg-slate-50 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                    placeholder="••••••••"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">
                    Role *
                  </label>
                  <select
                    required
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm bg-slate-50 focus:bg-white text-slate-800 font-semibold outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                  >
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">
                    Branch Assignment
                  </label>
                  <select
                    value={formData.branchId}
                    onChange={(e) => setFormData({ ...formData, branchId: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm bg-slate-50 focus:bg-white text-slate-800 font-semibold outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                  >
                    <option value="">All Branches / Head Office Global</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} {b.code ? `(${b.code})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </form>
            </div>

            <div className="p-5 border-t border-slate-100 bg-white">
              <button
                type="submit"
                form="userForm"
                disabled={isSubmitting}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl shadow-[0_4px_14px_rgba(37,99,235,0.25)] transition-all flex items-center justify-center disabled:opacity-70"
              >
                {isSubmitting ? (
                  <>
                    <Activity className="w-4 h-4 mr-2 animate-spin" /> Saving...
                  </>
                ) : formData.id > 0 ? (
                  "Update User"
                ) : (
                  "Create User Account"
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
