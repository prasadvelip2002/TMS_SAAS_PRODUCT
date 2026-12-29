"use client";

import { useEffect, useState, useMemo } from "react";
import { fetchApi, sendWhatsAppMessage } from "@/lib/api";
import { ProtoTable, Td } from "@/components/PrototypeUI";
import {
  Search, Grid, List, Banknote, Building, CreditCard, CheckCircle,
  X, Loader2, RefreshCw, Copy, Check, ArrowRight, MessageCircle,
  Clock, AlertTriangle, Wallet
} from "lucide-react";
import Link from "next/link";

type AdvanceStatusFilter = "PENDING" | "PAID" | "ALL";

export default function AdvancePaymentPage() {
  const [trips, setTrips] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<AdvanceStatusFilter>("PENDING");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");

  // Payment Slide-Over State
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [selectedTrip, setSelectedTrip] = useState<any | null>(null);
  const [payAmount, setPayAmount] = useState<string>("");
  const [utrNumber, setUtrNumber] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await fetchApi("/Trips");
      // Filter for trips that have an advance amount setup and belong to a vendor (exclude Own Fleet)
      setTrips(
        (Array.isArray(data) ? data : []).filter(
          (t: any) => t.advanceAmount > 0 && t.vendorId
        )
      );
    } catch (error) {
      console.error("Failed to load advance payment trips:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const isTripAdvancePaid = (trip: any) =>
    Boolean(
      trip.payments &&
        trip.payments.some(
          (p: any) => p.type === "Advance" && p.status === "Completed"
        )
    );

  const getPaidAdvancePayment = (trip: any) =>
    (trip.payments || []).find(
      (p: any) => p.type === "Advance" && p.status === "Completed"
    );

  const metrics = useMemo(() => {
    let pendingCount = 0;
    let pendingAmount = 0;
    let paidCount = 0;
    let paidAmount = 0;

    trips.forEach((t) => {
      const adv = Number(t.advanceAmount || 0);
      if (isTripAdvancePaid(t)) {
        paidCount++;
        const paidRow = getPaidAdvancePayment(t);
        paidAmount += Number(paidRow?.amount || adv);
      } else {
        pendingCount++;
        pendingAmount += adv;
      }
    });

    return {
      allCount: trips.length,
      pendingCount,
      pendingAmount,
      paidCount,
      paidAmount,
      totalScheduled: pendingAmount + paidAmount,
    };
  }, [trips]);

  const filteredTrips = useMemo(() => {
    return trips.filter((trip) => {
      const paid = isTripAdvancePaid(trip);
      if (statusFilter === "PENDING" && paid) return false;
      if (statusFilter === "PAID" && !paid) return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        `trp-${trip.id}`.toLowerCase().includes(q) ||
        `trp-${1000 + trip.id}`.toLowerCase().includes(q) ||
        trip.id?.toString().includes(q) ||
        trip.vendor?.name?.toLowerCase().includes(q) ||
        trip.vendor?.bankAccountNumber?.toLowerCase().includes(q) ||
        trip.vendor?.bankName?.toLowerCase().includes(q) ||
        trip.vendor?.bankIFSC?.toLowerCase().includes(q) ||
        trip.indent?.source?.toLowerCase().includes(q) ||
        trip.indent?.destination?.toLowerCase().includes(q) ||
        trip.vehicle?.vehicleNumber?.toLowerCase().includes(q) ||
        trip.advanceAmount?.toString().includes(q)
      );
    });
  }, [trips, statusFilter, searchQuery]);

  const openProcessPanel = (trip: any) => {
    setSelectedTrip(trip);
    setPayAmount(String(trip.advanceAmount || 0));
    setUtrNumber("");
    setIsPanelOpen(true);
  };

  const copyText = (val: string, label: string) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handlePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(payAmount);
    if (!selectedTrip || !utrNumber.trim() || isNaN(numericAmount) || numericAmount <= 0) {
      alert("Please enter a valid payment amount and UTR reference.");
      return;
    }

    setIsSubmitting(true);
    try {
      await fetchApi("/Payments", {
        method: "POST",
        body: JSON.stringify({
          tripId: selectedTrip.id,
          amount: numericAmount,
          type: "Advance",
          beneficiaryType: "Vendor",
          utrNumber: utrNumber.trim(),
          status: "Completed",
          paymentDate: new Date().toISOString(),
        }),
      });
      setIsPanelOpen(false);
      setSelectedTrip(null);
      await loadData();
      alert("✅ Advance payment logged and recorded in ledger!");
    } catch (error) {
      console.error("Failed to process advance payment:", error);
      alert("Failed to process advance payment.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const sendWhatsAppAdvice = async (trip: any, amount: number, utrRef?: string) => {
    const phone = (trip?.vendor?.phone || "").replace(/\D/g, "");
    if (!phone) {
      alert("Vendor phone number is missing.");
      return;
    }
    const route = `${trip?.indent?.source || "Origin"} to ${trip?.indent?.destination || "Destination"}`;
    const msg =
      `Hello ${trip?.vendor?.name || "Partner"},\n\nAdvance payment for TRP-${trip.id} (${route}) has been released.\n\n• Advance Paid: ₹${amount.toLocaleString("en-IN")}${utrRef ? `\n• UTR Ref: ${utrRef}` : ""}\n\nPlease ensure timely truck reporting and POD upload after delivery.`;

    try {
      const res: any = await sendWhatsAppMessage({
        phoneNumber: phone,
        recipientName: trip?.vendor?.name || "Vendor Partner",
        templateName: "advance_disbursed",
        message: msg,
        relatedTripId: trip.id,
      });
      if (res?.success) {
        alert(`✅ Advance payment advice sent directly via WhatsApp Business API to ${trip?.vendor?.name || "Vendor"} (+91 ${phone.slice(-10)})!`);
      } else {
        alert(res?.errorMessage || "Failed to send WhatsApp payment advice.");
      }
    } catch (err: any) {
      alert(err?.message || "Failed to send WhatsApp payment advice.");
    }
  };

  return (
    <div className="relative min-h-full flex flex-col space-y-4">
      {/* HEADER SECTION */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-1 shrink-0">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-disp font-bold text-2xl sm:text-[28px] text-slate-900 tracking-tight leading-tight">
              Vendor Advance Payments
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
              Dispatch Disbursements
            </span>
          </div>
          <p className="text-xs sm:text-[14px] text-slate-500 mt-1 font-medium">
            Process bank advances for market vendor trucks and reconcile UTRs with final settlements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <div className="relative flex items-center flex-1 sm:flex-initial">
            <Search className="w-[16px] h-[16px] text-slate-400 absolute left-[14px] top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search trip #, vendor, truck, bank..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full sm:w-[250px] md:w-[290px] h-[40px] bg-white border border-slate-200 rounded-[12px] pl-[40px] pr-[34px] text-xs sm:text-[13px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all shadow-sm"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 rounded-full hover:bg-slate-100"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            onClick={loadData}
            title="Refresh Advance Queue"
            className="p-2.5 bg-white border border-slate-200 rounded-[12px] text-slate-600 hover:text-blue-600 hover:bg-slate-50 transition-colors shadow-sm"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-blue-600" : ""}`} />
          </button>

          <div className="flex bg-white border border-slate-200 rounded-[12px] p-1 shadow-sm shrink-0">
            <button
              onClick={() => setViewMode("list")}
              title="List View"
              className={`p-1.5 rounded-[8px] transition-colors ${viewMode === "list" ? "bg-slate-100 text-slate-800 shadow-sm" : "text-slate-400 hover:text-slate-800"}`}
            >
              <List className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode("grid")}
              title="Card View"
              className={`p-1.5 rounded-[8px] transition-colors ${viewMode === "grid" ? "bg-slate-100 text-slate-800 shadow-sm" : "text-slate-400 hover:text-slate-800"}`}
            >
              <Grid className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* KPI SUMMARY STRIP */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 shrink-0">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Pending Advance Queue
            </span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-amber-600">
            ₹{metrics.pendingAmount.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium">
            {metrics.pendingCount} vendor trips awaiting disbursement
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Advances Disbursed (UTR)
            </span>
            <CheckCircle className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-600">
            ₹{metrics.paidAmount.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium">
            {metrics.paidCount} advance payouts completed
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Total Scheduled Advances
            </span>
            <Banknote className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900">
            ₹{metrics.totalScheduled.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium">
            Across {metrics.allCount} active & closed vendor trips
          </div>
        </div>
      </div>

      {/* FILTER TABS */}
      <div className="flex items-center justify-between flex-wrap gap-2 shrink-0">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <button
            onClick={() => setStatusFilter("PENDING")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
              statusFilter === "PENDING"
                ? "bg-amber-500 text-white shadow-sm shadow-amber-500/20"
                : "bg-white text-amber-700 hover:bg-amber-50 border border-amber-200"
            }`}
          >
            Pending Payment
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
            onClick={() => setStatusFilter("PAID")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
              statusFilter === "PAID"
                ? "bg-emerald-600 text-white shadow-sm shadow-emerald-600/20"
                : "bg-white text-emerald-700 hover:bg-emerald-50 border border-emerald-200"
            }`}
          >
            Paid & Settled
            <span
              className={`px-1.5 py-0.2 rounded-full text-[11px] ${
                statusFilter === "PAID"
                  ? "bg-emerald-700 text-white"
                  : "bg-emerald-100 text-emerald-800"
              }`}
            >
              {metrics.paidCount}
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
            All Vendor Advances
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

        <Link
          href="/payments/settlements"
          className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-xl border border-blue-200 transition-colors"
        >
          Final Vendor Settlements <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* MAIN CONTENT */}
      {viewMode === "list" ? (
        <div className="bg-white border border-slate-200 rounded-[16px] overflow-hidden shadow-sm flex-1 flex flex-col">
          <div className="overflow-auto flex-1">
            <ProtoTable
              headers={[
                "TRIP & ROUTE",
                "VENDOR & BANK DETAILS",
                "FREIGHT vs ADVANCE",
                "STATUS",
                "ACTION",
              ]}
            >
              {loading ? (
                <tr>
                  <Td colSpan={5} className="text-center py-16">
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <Loader2 className="w-10 h-10 mb-3 animate-spin text-slate-300" />
                      <span className="text-[14px] font-medium">Loading Advance Payments...</span>
                    </div>
                  </Td>
                </tr>
              ) : filteredTrips.length === 0 ? (
                <tr>
                  <Td colSpan={5} className="text-center py-20">
                    <div className="flex flex-col items-center justify-center">
                      <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-4 border border-slate-100">
                        <Banknote className="w-8 h-8 text-slate-300" />
                      </div>
                      <h3 className="text-[16px] font-bold text-slate-800 mb-1">
                        {searchQuery
                          ? "No matching advance payments found"
                          : "No Advance Payments in this Filter"}
                      </h3>
                      <p className="text-[14px] text-slate-500 max-w-sm mx-auto mb-4">
                        {searchQuery
                          ? `No records matched "${searchQuery}".`
                          : "All matching vendor trip advances have been processed."}
                      </p>
                      {(searchQuery || statusFilter !== "PENDING") && (
                        <button
                          onClick={() => {
                            setSearchQuery("");
                            setStatusFilter("PENDING");
                          }}
                          className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs px-4 py-2 rounded-xl transition-all"
                        >
                          Reset Filters
                        </button>
                      )}
                    </div>
                  </Td>
                </tr>
              ) : (
                filteredTrips.map((trip) => {
                  const paidPayment = getPaidAdvancePayment(trip);
                  const isPaid = Boolean(paidPayment);
                  const carrierFreight =
                    trip.supplierRate && trip.supplierRate > 0
                      ? trip.supplierRate
                      : trip.freightCharges || 0;
                  const advPct =
                    carrierFreight > 0
                      ? Math.round((trip.advanceAmount / carrierFreight) * 100)
                      : 0;

                  return (
                    <tr
                      key={trip.id}
                      className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 last:border-0"
                    >
                      <Td>
                        <div className="font-mono text-[13px] font-bold text-slate-800 flex items-center gap-1.5">
                          <Link
                            href={`/trips/${trip.id}/lr`}
                            className="hover:text-blue-600 hover:underline"
                          >
                            TRP-{trip.id}
                          </Link>
                          <span className="text-[10px] font-sans font-semibold px-1.5 py-0.2 rounded bg-slate-100 text-slate-600">
                            {trip.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                          {trip.indent?.source || "Origin"} &rarr;{" "}
                          {trip.indent?.destination || "Dest"}
                        </div>
                        {trip.vehicle?.vehicleNumber && (
                          <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                            {trip.vehicle.vehicleNumber}
                            {trip.driver?.name ? ` • ${trip.driver.name}` : ""}
                          </div>
                        )}
                      </Td>
                      <Td>
                        <div className="font-bold text-slate-800 text-[13px]">
                          {trip.vendor?.name || `Vendor #${trip.vendorId}`}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          {trip.vendor?.bankAccountNumber
                            ? `${trip.vendor.bankName || "Bank"}: ${
                                trip.vendor.bankAccountNumber
                              } (${trip.vendor.bankIFSC || "IFSC"})`
                            : "No Bank Details Saved"}
                        </div>
                      </Td>
                      <Td>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[15px] font-black text-slate-900">
                            ₹{Number(trip.advanceAmount || 0).toLocaleString("en-IN")}
                          </span>
                          {advPct > 0 && (
                            <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.2 rounded border border-blue-200">
                              {advPct}%
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          of ₹{Number(carrierFreight).toLocaleString("en-IN")} freight
                        </div>
                      </Td>
                      <Td>
                        {isPaid ? (
                          <div>
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Paid
                            </span>
                            {paidPayment?.utrNumber && (
                              <div className="text-[10px] font-mono text-slate-500 mt-1">
                                UTR: {paidPayment.utrNumber}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200">
                            Pending Payment
                          </span>
                        )}
                      </Td>
                      <Td>
                        {isPaid ? (
                          <div className="flex items-center gap-2">
                            <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5">
                              <CheckCircle className="w-3.5 h-3.5" /> Disbursed
                            </span>
                            {trip.vendor?.phone && (
                              <button
                                onClick={() =>
                                  sendWhatsAppAdvice(
                                    trip,
                                    Number(paidPayment?.amount || trip.advanceAmount),
                                    paidPayment?.utrNumber
                                  )
                                }
                                title="Send WhatsApp payment advice"
                                className="p-1.5 bg-white hover:bg-emerald-50 text-emerald-600 border border-slate-200 rounded-xl transition-colors shadow-2xs"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <button
                            onClick={() => openProcessPanel(trip)}
                            className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5"
                          >
                            <CreditCard className="w-3.5 h-3.5 text-emerald-400" />
                            Pay Advance
                          </button>
                        )}
                      </Td>
                    </tr>
                  );
                })
              )}
            </ProtoTable>
          </div>
        </div>
      ) : (
        /* GRID VIEW */
        <div className="flex flex-col min-h-0 flex-1">
          {loading ? (
            <div className="flex justify-center p-16">
              <Loader2 className="animate-spin text-blue-600 w-8 h-8" />
            </div>
          ) : filteredTrips.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-20 flex flex-col items-center justify-center text-center mt-2">
              <Banknote className="w-12 h-12 text-slate-300 mb-3" />
              <h3 className="text-base font-bold text-slate-800 mb-1">No Advance Payments</h3>
              <p className="text-xs text-slate-500 max-w-sm">
                Adjust filters or search criteria to see vendor advance records.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredTrips.map((trip) => {
                const paidPayment = getPaidAdvancePayment(trip);
                const isPaid = Boolean(paidPayment);

                return (
                  <div
                    key={trip.id}
                    className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col"
                  >
                    <div className="bg-slate-50/80 p-4 border-b border-slate-100 flex justify-between items-center">
                      <div>
                        <div className="font-mono font-bold text-slate-900 text-sm">
                          TRP-{trip.id}
                        </div>
                        <div className="text-xs font-semibold text-slate-600 mt-0.5">
                          {trip.vendor?.name || `Vendor #${trip.vendorId}`}
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                          isPaid
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-amber-50 text-amber-700 border border-amber-200"
                        }`}
                      >
                        {isPaid ? "Paid" : "Pending"}
                      </span>
                    </div>

                    <div className="p-4 flex-1 space-y-3 text-xs">
                      <div className="flex items-center justify-between font-medium text-slate-700">
                        <span>{trip.indent?.source || "Origin"}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                        <span>{trip.indent?.destination || "Dest"}</span>
                      </div>

                      <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 flex justify-between items-center">
                        <span className="text-slate-500 font-semibold">Advance Due</span>
                        <span className="text-lg font-black text-slate-900">
                          ₹{Number(trip.advanceAmount || 0).toLocaleString("en-IN")}
                        </span>
                      </div>

                      {trip.vendor?.bankAccountNumber && (
                        <div className="text-[11px] font-mono text-slate-500 truncate">
                          {trip.vendor.bankName}: {trip.vendor.bankAccountNumber} (
                          {trip.vendor.bankIFSC})
                        </div>
                      )}
                    </div>

                    <div className="p-3 bg-white border-t border-slate-100">
                      {isPaid ? (
                        <div className="text-center text-xs font-bold text-emerald-700 bg-emerald-50 py-2 rounded-xl border border-emerald-200">
                          Disbursed · UTR: {paidPayment?.utrNumber || "Logged"}
                        </div>
                      ) : (
                        <button
                          onClick={() => openProcessPanel(trip)}
                          className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-sm"
                        >
                          <CreditCard className="w-4 h-4 text-emerald-400" /> Process Advance Payout
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* OVERLAY */}
      <div
        className={`fixed inset-0 bg-slate-900/30 backdrop-blur-sm z-40 transition-opacity duration-300 ${
          isPanelOpen ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        onClick={() => setIsPanelOpen(false)}
      />

      {/* PROCESS PAYMENT SIDE PANEL */}
      <div
        className={`fixed top-0 right-0 h-full w-full sm:w-[460px] max-w-full bg-white shadow-2xl z-50 transform transition-transform duration-300 ease-in-out flex flex-col border-l border-slate-200 ${
          isPanelOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
          <div>
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-blue-600" /> Process Vendor Advance
            </h2>
            <p className="text-xs text-slate-500 mt-1 font-medium">
              TRP-{selectedTrip?.id} • {selectedTrip?.indent?.source} →{" "}
              {selectedTrip?.indent?.destination}
            </p>
          </div>
          <button
            onClick={() => setIsPanelOpen(false)}
            className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <form id="payment-form" onSubmit={handlePayment} className="space-y-5">
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 shadow-sm">
              <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider mb-1">
                Scheduled Trip Advance
              </div>
              <div className="text-3xl font-black text-emerald-900">
                ₹{Number(selectedTrip?.advanceAmount || 0).toLocaleString("en-IN")}
              </div>
              <div className="text-xs text-emerald-700 mt-1 font-medium">
                Carrier Rate: ₹
                {Number(
                  selectedTrip?.supplierRate || selectedTrip?.freightCharges || 0
                ).toLocaleString("en-IN")}
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 pb-2">
                Beneficiary Bank Details
              </h3>

              <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl space-y-3 text-xs">
                <div className="flex justify-between items-center">
                  <span className="font-medium text-slate-500 flex items-center gap-1.5">
                    <Building className="w-3.5 h-3.5" /> Vendor
                  </span>
                  <span className="font-bold text-slate-900">{selectedTrip?.vendor?.name}</span>
                </div>

                {selectedTrip?.vendor?.bankAccountNumber ? (
                  <>
                    <div className="flex justify-between items-center pt-2 border-t border-slate-200/70">
                      <span className="font-medium text-slate-500">Account No.</span>
                      <div className="flex items-center gap-1.5 font-mono font-bold text-slate-900">
                        <span>{selectedTrip.vendor.bankAccountNumber}</span>
                        <button
                          type="button"
                          onClick={() =>
                            copyText(selectedTrip.vendor.bankAccountNumber, "acc")
                          }
                          className="text-slate-400 hover:text-blue-600"
                        >
                          {copiedField === "acc" ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-slate-500">Bank / IFSC</span>
                      <div className="flex items-center gap-1.5 font-mono font-bold text-slate-800">
                        <span>
                          {selectedTrip.vendor.bankName} ({selectedTrip.vendor.bankIFSC})
                        </span>
                        {selectedTrip.vendor.bankIFSC && (
                          <button
                            type="button"
                            onClick={() => copyText(selectedTrip.vendor.bankIFSC, "ifsc")}
                            className="text-slate-400 hover:text-blue-600"
                          >
                            {copiedField === "ifsc" ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center gap-2 text-amber-700 bg-amber-50 p-2.5 rounded-xl border border-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Bank account details not saved for this vendor.</span>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 pb-2">
                Disbursement Transaction
              </h3>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Disbursement Amount (₹) *
                </label>
                <input
                  required
                  type="number"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-4 py-2.5 text-sm bg-white text-slate-900 font-black outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Bank Reference / UTR Number *
                </label>
                <input
                  required
                  value={utrNumber}
                  onChange={(e) => setUtrNumber(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-4 py-3 text-sm bg-white text-slate-900 font-mono font-bold uppercase outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm"
                  placeholder="e.g. HDFC123456789"
                />
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Logged automatically to the Payment Ledger and deducted from final settlement.
                </p>
              </div>
            </div>
          </form>
        </div>

        <div className="p-5 border-t border-slate-100 bg-white flex gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setIsPanelOpen(false)}
            className="flex-1 bg-white border border-slate-200 text-slate-700 font-bold py-3 rounded-xl hover:bg-slate-50 transition-colors text-xs sm:text-sm"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="payment-form"
            disabled={isSubmitting || !utrNumber.trim()}
            className="flex-[2] bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 px-6 rounded-xl transition-all shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 text-xs sm:text-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Confirm Advance Payout"}
          </button>
        </div>
      </div>
    </div>
  );
}
