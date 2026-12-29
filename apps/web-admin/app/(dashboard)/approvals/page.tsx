"use client";

import { useEffect, useState, useMemo } from "react";
import { fetchApi, approveCharge, rejectCharge } from "@/lib/api";
import { ProtoTable, Td, Badge } from "@/components/PrototypeUI";
import {
  Search, X, CheckCircle, XCircle, Clock, ShieldCheck,
  Loader2, RefreshCw, Truck, Building2, ArrowRight, Receipt
} from "lucide-react";
import Link from "next/link";

type ApprovalFilter = "PENDING" | "APPROVED" | "REJECTED" | "ALL";

export default function ApprovalsPage() {
  const [charges, setCharges] = useState<any[]>([]);
  const [loadingPage, setLoadingPage] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<ApprovalFilter>("PENDING");

  const loadData = async () => {
    setLoadingPage(true);
    try {
      const data = await fetchApi("/AdditionalCharges");
      setCharges(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error("Failed to load approval claims:", e);
    } finally {
      setLoadingPage(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const isPendingStatus = (status?: string) =>
    !status || status === "Pending" || status === "PendingApproval";

  const metrics = useMemo(() => {
    let pendingCount = 0;
    let pendingAmount = 0;
    let approvedCount = 0;
    let approvedAmount = 0;
    let rejectedCount = 0;
    let billableApproved = 0;

    charges.forEach((c) => {
      const amt = Number(c.amount) || 0;
      if (isPendingStatus(c.status)) {
        pendingCount++;
        pendingAmount += amt;
      } else if (c.status === "Approved") {
        approvedCount++;
        approvedAmount += amt;
        if (c.billableToCustomer) billableApproved += amt;
      } else if (c.status === "Rejected") {
        rejectedCount++;
      }
    });

    return {
      allCount: charges.length,
      pendingCount,
      pendingAmount,
      approvedCount,
      approvedAmount,
      rejectedCount,
      billableApproved,
    };
  }, [charges]);

  const filteredCharges = useMemo(() => {
    return charges.filter((c) => {
      if (statusFilter === "PENDING" && !isPendingStatus(c.status)) return false;
      if (statusFilter === "APPROVED" && c.status !== "Approved") return false;
      if (statusFilter === "REJECTED" && c.status !== "Rejected") return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        c.tripId?.toString().includes(q) ||
        `trp-${c.tripId}`.toLowerCase().includes(q) ||
        `trp-${1000 + (c.tripId || 0)}`.toLowerCase().includes(q) ||
        c.chargeType?.toLowerCase().includes(q) ||
        c.description?.toLowerCase().includes(q) ||
        c.trip?.indent?.customer?.name?.toLowerCase().includes(q) ||
        c.trip?.vendor?.name?.toLowerCase().includes(q) ||
        c.trip?.indent?.source?.toLowerCase().includes(q) ||
        c.trip?.indent?.destination?.toLowerCase().includes(q) ||
        c.amount?.toString().includes(q)
      );
    });
  }, [charges, statusFilter, searchQuery]);

  const handleApprove = async (id: number) => {
    if (!confirm("Approve this route expense claim? It will automatically reflect in Customer Billing / Vendor Settlement.")) return;
    setActionLoadingId(id);
    try {
      await approveCharge(id);
      await loadData();
    } catch (e) {
      alert("Failed to approve claim.");
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleReject = async (id: number) => {
    if (!confirm("Reject this route expense claim?")) return;
    setActionLoadingId(id);
    try {
      await rejectCharge(id);
      await loadData();
    } catch (e) {
      alert("Failed to reject claim.");
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <div className="space-y-5 pb-12">
      {/* HEADER */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-disp font-bold text-2xl sm:text-[28px] text-slate-900 tracking-tight leading-tight">
              Manager Approvals & Claims
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
              Financial Controls
            </span>
          </div>
          <p className="text-xs sm:text-[14px] text-slate-500 mt-1 font-medium">
            Review detention, halting, loading, and on-road expense claims before final vendor settlement or customer billing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex items-center flex-1 sm:flex-initial">
            <Search className="w-[16px] h-[16px] text-slate-400 absolute left-[14px] top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search trip #, customer, vendor, charge..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full sm:w-[260px] h-[40px] bg-white border border-slate-200 rounded-[12px] pl-[40px] pr-[34px] text-xs sm:text-[13px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all shadow-sm"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 rounded-full hover:bg-slate-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            onClick={loadData}
            title="Refresh Approvals"
            className="p-2.5 bg-white border border-slate-200 rounded-[12px] text-slate-600 hover:text-blue-600 hover:bg-slate-50 transition-colors shadow-sm"
          >
            <RefreshCw className={`w-4 h-4 ${loadingPage ? "animate-spin text-blue-600" : ""}`} />
          </button>

          <Link
            href="/trips/charges"
            className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all"
          >
            <Receipt className="w-4 h-4 text-blue-400" />
            Manage / Log Charges
          </Link>
        </div>
      </div>

      {/* KPI CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Pending Approval
            </span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-amber-600">
            ₹{metrics.pendingAmount.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium">
            {metrics.pendingCount} requests awaiting decision
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Approved Claims
            </span>
            <CheckCircle className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-600">
            ₹{metrics.approvedAmount.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium">
            {metrics.approvedCount} verified expenses
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Customer Recoverable
            </span>
            <Building2 className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-blue-600">
            ₹{metrics.billableApproved.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium">
            Billable to customer invoices
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Rejected Requests
            </span>
            <XCircle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900">
            {metrics.rejectedCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium">
            Declined expense claims
          </div>
        </div>
      </div>

      {/* FILTER CHIPS */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        <button
          onClick={() => setStatusFilter("PENDING")}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
            statusFilter === "PENDING"
              ? "bg-amber-500 text-white shadow-sm shadow-amber-500/20"
              : "bg-white text-amber-700 hover:bg-amber-50 border border-amber-200"
          }`}
        >
          Pending Approval
          <span
            className={`px-1.5 py-0.2 rounded-full text-[11px] ${
              statusFilter === "PENDING"
                ? "bg-amber-600 text-white"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            {metrics.pendingCount}
          </span>
        </button>

        <button
          onClick={() => setStatusFilter("APPROVED")}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
            statusFilter === "APPROVED"
              ? "bg-emerald-600 text-white shadow-sm shadow-emerald-600/20"
              : "bg-white text-emerald-700 hover:bg-emerald-50 border border-emerald-200"
          }`}
        >
          Approved
          <span
            className={`px-1.5 py-0.2 rounded-full text-[11px] ${
              statusFilter === "APPROVED"
                ? "bg-emerald-700 text-white"
                : "bg-emerald-100 text-emerald-800"
            }`}
          >
            {metrics.approvedCount}
          </span>
        </button>

        <button
          onClick={() => setStatusFilter("REJECTED")}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
            statusFilter === "REJECTED"
              ? "bg-rose-600 text-white shadow-sm shadow-rose-600/20"
              : "bg-white text-rose-700 hover:bg-rose-50 border border-rose-200"
          }`}
        >
          Rejected
          <span
            className={`px-1.5 py-0.2 rounded-full text-[11px] ${
              statusFilter === "REJECTED"
                ? "bg-rose-700 text-white"
                : "bg-rose-100 text-rose-800"
            }`}
          >
            {metrics.rejectedCount}
          </span>
        </button>

        <button
          onClick={() => setStatusFilter("ALL")}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
            statusFilter === "ALL"
              ? "bg-slate-900 text-white shadow-sm"
              : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
          }`}
        >
          All Claims
          <span
            className={`px-1.5 py-0.2 rounded-full text-[11px] ${
              statusFilter === "ALL"
                ? "bg-slate-800 text-white"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {metrics.allCount}
          </span>
        </button>
      </div>

      {/* APPROVALS TABLE */}
      <div className="bg-white border border-slate-200 rounded-[16px] overflow-hidden shadow-sm">
        <div className="overflow-auto">
          <ProtoTable
            headers={[
              "DATE & TRIP",
              "CUSTOMER & ROUTE",
              "CHARGE TYPE & REMARKS",
              "ALLOCATION",
              "AMOUNT",
              "STATUS",
              "ACTIONS",
            ]}
          >
            {loadingPage ? (
              <tr>
                <Td colSpan={7} className="text-center py-16">
                  <Loader2 className="w-8 h-8 animate-spin text-blue-600 mx-auto mb-2" />
                  <span className="text-xs font-semibold text-slate-400">
                    Loading Approval Queue...
                  </span>
                </Td>
              </tr>
            ) : filteredCharges.length === 0 ? (
              <tr>
                <Td colSpan={7} className="text-center py-16">
                  <div className="flex flex-col items-center justify-center">
                    <div className="w-14 h-14 bg-emerald-50 rounded-full flex items-center justify-center mb-3 border border-emerald-100">
                      <ShieldCheck className="w-7 h-7 text-emerald-500" />
                    </div>
                    <h3 className="text-base font-bold text-slate-800 mb-1">
                      {searchQuery
                        ? "No Matching Approval Requests"
                        : statusFilter === "PENDING"
                        ? "All Approvals Caught Up!"
                        : "No Expense Claims Found"}
                    </h3>
                    <p className="text-xs text-slate-500 max-w-sm">
                      {searchQuery
                        ? `No claims matched "${searchQuery}".`
                        : "There are no expense claims currently matching this approval filter."}
                    </p>
                  </div>
                </Td>
              </tr>
            ) : (
              filteredCharges.map((charge) => {
                const pending = isPendingStatus(charge.status);
                return (
                  <tr
                    key={charge.id}
                    className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 last:border-0 text-xs"
                  >
                    <Td>
                      <Link
                        href={`/trips/${charge.tripId}/tracking`}
                        className="font-mono font-bold text-blue-600 hover:underline block"
                      >
                        TRP-{charge.tripId}
                      </Link>
                      <span className="text-[11px] text-slate-400">
                        {new Date(charge.createdAt).toLocaleDateString()}
                      </span>
                    </Td>
                    <Td>
                      <div className="font-bold text-slate-800">
                        {charge.trip?.indent?.customer?.name || "Trip Customer"}
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                        <span>{charge.trip?.indent?.source || "Origin"}</span>
                        <ArrowRight className="w-3 h-3 text-slate-300" />
                        <span>{charge.trip?.indent?.destination || "Dest"}</span>
                      </div>
                    </Td>
                    <Td>
                      <span className="font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                        {charge.chargeType}
                      </span>
                      {charge.description && (
                        <div className="text-[11px] text-slate-500 mt-1 max-w-[220px] truncate" title={charge.description}>
                          {charge.description}
                        </div>
                      )}
                    </Td>
                    <Td>
                      <div className="flex flex-col gap-1">
                        {charge.payableToVendor && (
                          <span className="text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 rounded w-max">
                            Payable to Vendor
                          </span>
                        )}
                        {charge.billableToCustomer && (
                          <span className="text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded w-max">
                            Billable to Customer
                          </span>
                        )}
                        {!charge.payableToVendor && !charge.billableToCustomer && (
                          <span className="text-[10px] text-slate-400">Internal Cost</span>
                        )}
                      </div>
                    </Td>
                    <Td className="font-black text-slate-900 text-sm">
                      ₹{Number(charge.amount || 0).toLocaleString("en-IN")}
                    </Td>
                    <Td>
                      <Badge
                        color={
                          charge.status === "Approved"
                            ? "green"
                            : charge.status === "Rejected"
                            ? "red"
                            : "orange"
                        }
                      >
                        {charge.status || "Pending"}
                      </Badge>
                    </Td>
                    <Td>
                      {pending ? (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleApprove(charge.id)}
                            disabled={actionLoadingId === charge.id}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1 shadow-2xs disabled:opacity-50"
                          >
                            {actionLoadingId === charge.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <CheckCircle className="w-3.5 h-3.5" />
                            )}
                            Approve
                          </button>
                          <button
                            onClick={() => handleReject(charge.id)}
                            disabled={actionLoadingId === charge.id}
                            className="bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1 disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] font-semibold text-slate-400">
                          Reviewed
                        </span>
                      )}
                    </Td>
                  </tr>
                );
              })
            )}
          </ProtoTable>
        </div>
      </div>
    </div>
  );
}
