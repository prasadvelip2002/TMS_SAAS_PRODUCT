"use client";

import { useEffect, useState, useMemo } from "react";
import { fetchApi, sendWhatsAppMessage } from "@/lib/api";
import { ProtoTable, Td } from "@/components/PrototypeUI";
import {
  Loader2, DollarSign, Wallet, CheckCircle, Search, Grid, List, X,
  Handshake, Printer, FileText, Building2, AlertTriangle, RefreshCw,
  Copy, Check, MessageCircle, ArrowRight, ShieldCheck, Receipt, Banknote
} from "lucide-react";
import Link from "next/link";

function computeTripSettlement(trip: any) {
  const baseAmount =
    trip?.supplierRate && Number(trip.supplierRate) > 0
      ? Number(trip.supplierRate)
      : Number(trip?.freightCharges || 0);
  const tollCharges = Number(trip?.tollCharges || 0);
  const approvedExtrasList = (trip?.additionalCharges || []).filter(
    (c: any) => c.payableToVendor && (c.status === "Approved" || !c.status)
  );
  const vendorAddCharges = approvedExtrasList.reduce(
    (acc: number, c: any) => acc + (Number(c.amount) || 0),
    0
  );
  const grossPayable = baseAmount + tollCharges + vendorAddCharges;
  const advanceAgreed = Number(trip?.advanceAmount || 0);
  const advancePayments = (trip?.payments || []).filter(
    (p: any) => p.type === "Advance" && p.status === "Completed"
  );
  const advanceDisbursed = advancePayments.reduce(
    (acc: number, p: any) => acc + (Number(p.amount) || 0),
    0
  );
  const finalPayments = (trip?.payments || []).filter(
    (p: any) => p.type === "Final" && p.status === "Completed"
  );
  const finalPaid = finalPayments.reduce(
    (acc: number, p: any) => acc + (Number(p.amount) || 0),
    0
  );
  const balanceDue = grossPayable - advanceAgreed;

  return {
    baseAmount,
    tollCharges,
    approvedExtrasList,
    vendorAddCharges,
    grossPayable,
    advanceAgreed,
    advancePayments,
    advanceDisbursed,
    finalPayments,
    finalPaid,
    balanceDue,
  };
}

function parseTdsRate(tdsInfo?: string | null): number {
  if (!tdsInfo) return 0;
  const match = tdsInfo.match(/(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  const val = parseFloat(match[1]);
  return isNaN(val) ? 0 : val;
}

export default function VendorSettlementDashboard() {
  const [trips, setTrips] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"Pending" | "Settled" | "All">("Pending");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");

  // Settlement Panel
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [selectedTrip, setSelectedTrip] = useState<any>(null);
  const [utr, setUtr] = useState("");
  const [tdsPercent, setTdsPercent] = useState<number>(0);
  const [deductionAmount, setDeductionAmount] = useState<string>("0");
  const [remarks, setRemarks] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await fetchApi("/Finance/vendor-settlements");
      setTrips(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Failed to load vendor settlements:", error);
    } finally {
      setLoading(false);
    }
  };

  const metrics = useMemo(() => {
    let pendingCount = 0;
    let pendingBalanceTotal = 0;
    let settledCount = 0;
    let settledTotal = 0;
    let totalAdvances = 0;
    let totalExtras = 0;

    trips.forEach((t) => {
      const calc = computeTripSettlement(t);
      totalAdvances += calc.advanceAgreed;
      totalExtras += calc.vendorAddCharges + calc.tollCharges;

      if (t.isVendorSettled) {
        settledCount++;
        settledTotal += calc.finalPaid > 0 ? calc.finalPaid : Math.max(0, calc.balanceDue);
      } else {
        pendingCount++;
        pendingBalanceTotal += Math.max(0, calc.balanceDue);
      }
    });

    return {
      allCount: trips.length,
      pendingCount,
      pendingBalanceTotal,
      settledCount,
      settledTotal,
      totalAdvances,
      totalExtras,
    };
  }, [trips]);

  const filteredTrips = useMemo(() => {
    return trips.filter((t) => {
      if (filter === "Pending" && t.isVendorSettled) return false;
      if (filter === "Settled" && !t.isVendorSettled) return false;
      if (!searchQuery.trim()) return true;

      const q = searchQuery.toLowerCase().trim();
      return (
        `trp-${t.id}`.toLowerCase().includes(q) ||
        `trp-${1000 + t.id}`.toLowerCase().includes(q) ||
        t.id?.toString().includes(q) ||
        t.vendor?.name?.toLowerCase().includes(q) ||
        t.vendor?.pan?.toLowerCase().includes(q) ||
        t.indent?.source?.toLowerCase().includes(q) ||
        t.indent?.destination?.toLowerCase().includes(q) ||
        t.indent?.warehouseLocation?.toLowerCase().includes(q) ||
        t.vehicle?.vehicleNumber?.toLowerCase().includes(q) ||
        t.driver?.name?.toLowerCase().includes(q) ||
        t.lrNumber?.toLowerCase().includes(q) ||
        t.status?.toLowerCase().includes(q)
      );
    });
  }, [trips, filter, searchQuery]);

  const openPanel = (trip: any) => {
    setSelectedTrip(trip);
    setUtr("");
    setTdsPercent(parseTdsRate(trip.vendor?.tdsInfo));
    setDeductionAmount("0");
    setRemarks("");
    setIsPanelOpen(true);
  };

  const selectedCalc = useMemo(() => {
    if (!selectedTrip) return null;
    const base = computeTripSettlement(selectedTrip);
    const tdsAmount = Math.round(base.grossPayable * (tdsPercent / 100));
    const deduction = Math.max(0, parseFloat(deductionAmount) || 0);
    const netPayable = Math.max(0, base.grossPayable - base.advanceAgreed - tdsAmount - deduction);
    return {
      ...base,
      tdsAmount,
      deduction,
      netPayable,
    };
  }, [selectedTrip, tdsPercent, deductionAmount]);

  const copyToClipboard = (value: string, label: string) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTrip || !selectedCalc) return;
    if (!utr.trim()) return alert("Please enter the Bank UTR / Reference Number");

    setSubmitting(true);
    try {
      await fetchApi(`/Finance/vendor-settlement/${selectedTrip.id}`, {
        method: "POST",
        body: JSON.stringify({
          amount: selectedCalc.netPayable,
          utrNumber: utr.trim(),
          tdsAmount: selectedCalc.tdsAmount,
          tdsPercent,
          deductionAmount: selectedCalc.deduction,
          remarks: remarks.trim() || undefined,
        }),
      });
      setIsPanelOpen(false);
      await loadData();
      alert("✅ Vendor account settled and recorded in Payment Ledger!");
    } catch (e: any) {
      console.error("Failed to settle vendor:", e);
      alert(e?.message || "Failed to settle vendor");
    } finally {
      setSubmitting(false);
    }
  };

  const sendWhatsAppRemittance = async (trip: any, netPaid: number, utrRef?: string) => {
    const phone = (trip?.vendor?.phone || "").replace(/\D/g, "");
    if (!phone) {
      alert("Vendor does not have a phone number saved in Vendor Directory.");
      return;
    }
    const route = `${trip?.indent?.source || "Origin"} to ${trip?.indent?.destination || "Destination"}`;
    const msg =
      `Hello ${trip?.vendor?.name || "Partner"},\n\nFinal Freight Settlement for TRP-${trip.id} (${route}) has been processed.\n\n• Paid Amount: ₹${netPaid.toLocaleString("en-IN")}${utrRef ? `\n• UTR Ref: ${utrRef}` : ""}\n\nThank you for partnering with LogiPulse!`;

    try {
      const res: any = await sendWhatsAppMessage({
        phoneNumber: phone,
        recipientName: trip?.vendor?.name || "Vendor Partner",
        templateName: "settlement_remittance",
        message: msg,
        relatedTripId: trip.id,
      });
      if (res?.success) {
        alert(`✅ Remittance receipt dispatched directly via WhatsApp Business API to ${trip?.vendor?.name || "Vendor"} (+91 ${phone.slice(-10)})!`);
      } else {
        alert(res?.errorMessage || "Failed to send WhatsApp remittance receipt.");
      }
    } catch (err: any) {
      alert(err?.message || "Failed to dispatch WhatsApp remittance receipt.");
    }
  };

  return (
    <div className="relative min-h-full flex flex-col space-y-4">
      {/* HEADER SECTION */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-1 shrink-0">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-disp font-bold text-2xl sm:text-[28px] text-slate-900 tracking-tight leading-tight">
              Vendor Settlements
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
              Transporter Payables
            </span>
          </div>
          <p className="text-xs sm:text-[14px] text-slate-500 mt-1 font-medium">
            Reconcile closed POD trips, deduct advances & TDS (194C), and settle final vendor balances.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <div className="relative flex items-center flex-1 sm:flex-initial">
            <Search className="w-[16px] h-[16px] text-slate-400 absolute left-[14px] top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search trip #, vendor, truck, route..."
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
            title="Refresh Settlements"
            className="p-2.5 bg-white border border-slate-200 rounded-[12px] text-slate-600 hover:text-blue-600 hover:bg-slate-50 transition-colors shadow-sm"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-blue-600" : ""}`} />
          </button>

          <div className="flex bg-white border border-slate-200 rounded-[12px] p-1 shadow-sm shrink-0">
            <button
              onClick={() => setViewMode("list")}
              title="Table View"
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

      {/* KPI CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 shrink-0">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Pending Payables
            </span>
            <Wallet className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-amber-600">
            ₹{metrics.pendingBalanceTotal.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium">
            {metrics.pendingCount} closed trips awaiting payout
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Total Settled
            </span>
            <CheckCircle className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-600">
            ₹{metrics.settledTotal.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium">
            {metrics.settledCount} vendor accounts settled
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Advances Deducted
            </span>
            <Banknote className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900">
            ₹{metrics.totalAdvances.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium">
            Across {metrics.allCount} closed vendor trips
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Approved Vendor Extras
            </span>
            <Receipt className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-purple-600">
            ₹{metrics.totalExtras.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium">
            Tolls, halting & approved extra charges
          </div>
        </div>
      </div>

      {/* STATUS FILTER CHIPS */}
      <div className="flex items-center justify-between flex-wrap gap-2 shrink-0">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <button
            onClick={() => setFilter("Pending")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
              filter === "Pending"
                ? "bg-amber-500 text-white shadow-sm shadow-amber-500/20"
                : "bg-white text-amber-700 hover:bg-amber-50 border border-amber-200"
            }`}
          >
            Pending Payout
            <span
              className={`px-1.5 py-0.2 rounded-full text-[11px] ${
                filter === "Pending" ? "bg-amber-600 text-white" : "bg-amber-100 text-amber-800"
              }`}
            >
              {metrics.pendingCount}
            </span>
          </button>

          <button
            onClick={() => setFilter("Settled")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
              filter === "Settled"
                ? "bg-emerald-600 text-white shadow-sm shadow-emerald-600/20"
                : "bg-white text-emerald-700 hover:bg-emerald-50 border border-emerald-200"
            }`}
          >
            Settled History
            <span
              className={`px-1.5 py-0.2 rounded-full text-[11px] ${
                filter === "Settled" ? "bg-emerald-700 text-white" : "bg-emerald-100 text-emerald-800"
              }`}
            >
              {metrics.settledCount}
            </span>
          </button>

          <button
            onClick={() => setFilter("All")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
              filter === "All"
                ? "bg-slate-900 text-white shadow-sm"
                : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
            }`}
          >
            All Closed Trips
            <span
              className={`px-1.5 py-0.2 rounded-full text-[11px] ${
                filter === "All" ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-600"
              }`}
            >
              {metrics.allCount}
            </span>
          </button>
        </div>

        <Link
          href="/trips/advance-payment"
          className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-xl border border-blue-200 transition-colors"
        >
          Go to Advance Payments Desk <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* MAIN CONTENT: LIST OR GRID */}
      {viewMode === "list" ? (
        <div className="bg-white border border-slate-200 rounded-[16px] overflow-hidden shadow-sm flex-1 flex flex-col">
          <div className="overflow-auto flex-1">
            <ProtoTable
              headers={[
                "TRIP ID",
                "VENDOR & ROUTE",
                "GROSS PAYABLE",
                "ADVANCE",
                "NET BALANCE DUE",
                "ACTION",
              ]}
            >
              {loading ? (
                <tr>
                  <Td colSpan={6} className="text-center py-16">
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <Loader2 className="w-10 h-10 mb-3 animate-spin text-slate-300" />
                      <span className="text-[14px] font-medium">Loading Settlements...</span>
                    </div>
                  </Td>
                </tr>
              ) : filteredTrips.length === 0 ? (
                <tr>
                  <Td colSpan={6} className="text-center py-20">
                    <div className="flex flex-col items-center justify-center">
                      <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center mb-4 border border-emerald-100">
                        <Handshake className="w-8 h-8 text-emerald-500" />
                      </div>
                      <h3 className="text-[16px] font-bold text-slate-800 mb-1">
                        {searchQuery
                          ? "No matching settlements found"
                          : filter === "Pending"
                          ? "All Vendor Accounts Settled!"
                          : "No Trips Found"}
                      </h3>
                      <p className="text-[14px] text-slate-500 max-w-sm mx-auto mb-4">
                        {searchQuery
                          ? `No settlements matched "${searchQuery}".`
                          : "There are no closed vendor trips matching the current filter."}
                      </p>
                      {(searchQuery || filter !== "Pending") && (
                        <button
                          onClick={() => {
                            setSearchQuery("");
                            setFilter("Pending");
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
                  const calc = computeTripSettlement(trip);
                  const advanceUnpaidWarning =
                    calc.advanceAgreed > 0 && calc.advanceDisbursed === 0;

                  return (
                    <tr
                      key={trip.id}
                      className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 last:border-0"
                    >
                      <Td className="font-mono text-[13px] font-bold text-slate-700">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Link
                            href={`/trips/${trip.id}/lr`}
                            className="hover:text-blue-600 hover:underline"
                          >
                            TRP-{trip.id}
                          </Link>
                          {trip.legType === "InboundLeg1" && (
                            <span className="px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded text-[9px] font-bold uppercase">
                              Leg 1
                            </span>
                          )}
                          {trip.legType === "OutboundLeg2" && (
                            <span className="px-1.5 py-0.5 bg-purple-100 text-purple-700 rounded text-[9px] font-bold uppercase">
                              Leg 2
                            </span>
                          )}
                        </div>
                        {trip.podReceivedDate && (
                          <div className="text-[10px] text-emerald-600 font-sans font-semibold mt-0.5">
                            POD Approved {new Date(trip.podReceivedDate).toLocaleDateString()}
                          </div>
                        )}
                      </Td>
                      <Td>
                        <div className="font-bold text-slate-800 text-[13px]">
                          {trip.vendor?.name || `Vendor #${trip.vendorId}`}
                        </div>
                        <div className="text-[11px] text-slate-500 font-medium truncate max-w-[260px] mt-0.5">
                          {trip.legType === "InboundLeg1" ? (
                            <>
                              {trip.indent?.source} &rarr;{" "}
                              <span className="font-semibold text-purple-600">
                                {trip.indent?.warehouseLocation || "Hub"}
                              </span>
                            </>
                          ) : trip.legType === "OutboundLeg2" ? (
                            <>
                              <span className="font-semibold text-purple-600">
                                {trip.indent?.warehouseLocation || "Hub"}
                              </span>{" "}
                              &rarr; {trip.indent?.destination}
                            </>
                          ) : (
                            <>
                              {trip.indent?.source} &rarr; {trip.indent?.destination}
                            </>
                          )}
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
                          ₹{calc.grossPayable.toLocaleString("en-IN")}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Base: ₹{calc.baseAmount.toLocaleString("en-IN")}
                          {calc.vendorAddCharges + calc.tollCharges > 0 && (
                            <span className="text-purple-600 font-semibold ml-1">
                              +₹{(calc.vendorAddCharges + calc.tollCharges).toLocaleString("en-IN")} extras
                            </span>
                          )}
                        </div>
                      </Td>
                      <Td>
                        <div className="text-amber-600 font-bold text-[13px]">
                          ₹{calc.advanceAgreed.toLocaleString("en-IN")}
                        </div>
                        {calc.advanceAgreed > 0 && (
                          <div className="mt-0.5">
                            {advanceUnpaidWarning ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                                Unpaid in Adv. Desk
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                                UTR Paid (₹{calc.advanceDisbursed.toLocaleString("en-IN")})
                              </span>
                            )}
                          </div>
                        )}
                      </Td>
                      <Td>
                        {trip.isVendorSettled ? (
                          <div>
                            <span className="text-slate-700 font-bold text-[14px]">
                              ₹{(calc.finalPaid > 0 ? calc.finalPaid : Math.max(0, calc.balanceDue)).toLocaleString("en-IN")} Paid
                            </span>
                            {calc.finalPayments[0]?.utrNumber && (
                              <div className="text-[10px] font-mono text-slate-400 truncate max-w-[160px]" title={calc.finalPayments[0].utrNumber}>
                                UTR: {calc.finalPayments[0].utrNumber}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span
                            className={`font-black text-[15px] ${
                              calc.balanceDue < 0 ? "text-red-600" : "text-emerald-600"
                            }`}
                          >
                            ₹{calc.balanceDue.toLocaleString("en-IN")}
                          </span>
                        )}
                      </Td>
                      <Td>
                        {trip.isVendorSettled ? (
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => openPanel(trip)}
                              className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs"
                            >
                              <CheckCircle className="w-3.5 h-3.5" /> Receipt
                            </button>
                            {trip.vendor?.phone && (
                              <button
                                onClick={() =>
                                  sendWhatsAppRemittance(
                                    trip,
                                    calc.finalPaid > 0 ? calc.finalPaid : Math.max(0, calc.balanceDue),
                                    calc.finalPayments[0]?.utrNumber
                                  )
                                }
                                title="Send settlement receipt via WhatsApp"
                                className="p-1.5 bg-white hover:bg-emerald-50 text-emerald-600 border border-slate-200 rounded-xl transition-colors shadow-2xs"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <button
                            onClick={() => openPanel(trip)}
                            className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5"
                          >
                            <Wallet className="w-3.5 h-3.5 text-emerald-400" />
                            Settle Account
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
              <Handshake className="w-12 h-12 text-slate-300 mb-3" />
              <h3 className="text-base font-bold text-slate-800 mb-1">No Vendor Settlements Found</h3>
              <p className="text-xs text-slate-500 max-w-sm">
                Adjust your status filter or search query to view closed vendor trips.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredTrips.map((trip) => {
                const calc = computeTripSettlement(trip);
                return (
                  <div
                    key={trip.id}
                    className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col"
                  >
                    <div className="bg-slate-50/80 p-4 border-b border-slate-100 flex justify-between items-center">
                      <div>
                        <div className="font-mono font-bold text-slate-900 text-sm">TRP-{trip.id}</div>
                        <div className="text-xs font-semibold text-slate-600 mt-0.5">
                          {trip.vendor?.name || `Vendor #${trip.vendorId}`}
                        </div>
                      </div>
                      {trip.isVendorSettled ? (
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Settled
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                          Pending Payout
                        </span>
                      )}
                    </div>

                    <div className="p-4 flex-1 space-y-3 text-xs">
                      <div className="flex items-center justify-between text-slate-600 font-medium">
                        <span>{trip.indent?.source}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                        <span>{trip.indent?.destination}</span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-100">
                        <div>
                          <div className="text-[10px] text-slate-400 font-bold uppercase">Gross</div>
                          <div className="font-bold text-slate-800 mt-0.5">
                            ₹{calc.grossPayable.toLocaleString("en-IN")}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400 font-bold uppercase">Advance</div>
                          <div className="font-bold text-amber-600 mt-0.5">
                            -₹{calc.advanceAgreed.toLocaleString("en-IN")}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] text-slate-400 font-bold uppercase">Balance</div>
                          <div className="font-black text-emerald-600 mt-0.5">
                            ₹{calc.balanceDue.toLocaleString("en-IN")}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="p-3 bg-white border-t border-slate-100">
                      <button
                        onClick={() => openPanel(trip)}
                        className={`w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                          trip.isVendorSettled
                            ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200"
                            : "bg-slate-900 text-white hover:bg-slate-800 shadow-sm"
                        }`}
                      >
                        {trip.isVendorSettled ? (
                          <>
                            <CheckCircle className="w-4 h-4" /> View Settlement Receipt
                          </>
                        ) : (
                          <>
                            <Wallet className="w-4 h-4 text-emerald-400" /> Reconcile & Settle Balance
                          </>
                        )}
                      </button>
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

      {/* SLIDE-OVER PANEL: VENDOR SETTLEMENT */}
      <div
        className={`fixed top-0 right-0 h-full w-full sm:w-[520px] max-w-full bg-white shadow-2xl z-50 transform transition-transform duration-300 ease-in-out flex flex-col border-l border-slate-200 ${
          isPanelOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Handshake className="w-5 h-5 text-blue-600" /> Vendor Settlement
              </h2>
              {selectedTrip?.isVendorSettled ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                  Settled
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                  Ready for Payout
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1 font-medium">
              TRP-{selectedTrip?.id} • {selectedTrip?.vendor?.name}
            </p>
          </div>
          <button
            onClick={() => setIsPanelOpen(false)}
            className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {selectedTrip && selectedCalc && (
            <form id="settlement-form" onSubmit={handleSettle} className="space-y-5">
              {/* Vendor Bank & Tax Compliance Box */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2.5 text-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="font-bold text-slate-400 uppercase tracking-wider text-[10px] flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-blue-600" /> Beneficiary Bank & Tax Details
                  </span>
                  {selectedTrip.vendor?.pan ? (
                    <span className="font-mono text-[11px] font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                      PAN: {selectedTrip.vendor.pan}
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                      PAN Missing
                    </span>
                  )}
                </div>

                {selectedTrip.vendor?.bankAccountNumber ? (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <div className="text-[10px] text-slate-400">Bank Name</div>
                      <div className="font-bold text-slate-800">
                        {selectedTrip.vendor.bankName || "Registered Bank"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">IFSC Code</div>
                      <div className="flex items-center gap-1.5 font-mono font-bold text-slate-800">
                        <span>{selectedTrip.vendor.bankIFSC || "—"}</span>
                        {selectedTrip.vendor.bankIFSC && (
                          <button
                            type="button"
                            onClick={() => copyToClipboard(selectedTrip.vendor.bankIFSC, "ifsc")}
                            className="text-slate-400 hover:text-blue-600"
                          >
                            {copiedField === "ifsc" ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="col-span-2">
                      <div className="text-[10px] text-slate-400">Account Number</div>
                      <div className="flex items-center gap-1.5 font-mono font-bold text-slate-900 text-sm">
                        <span>{selectedTrip.vendor.bankAccountNumber}</span>
                        <button
                          type="button"
                          onClick={() =>
                            copyToClipboard(selectedTrip.vendor.bankAccountNumber, "acc")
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
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-amber-700 bg-amber-50 p-2.5 rounded-xl border border-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Bank account details not on file for this vendor.</span>
                  </div>
                )}
              </div>

              {/* Financial Reconciliation Breakdown */}
              <div className="bg-slate-50 border border-slate-200 p-5 rounded-2xl shadow-sm space-y-3 text-xs">
                <div className="text-[11px] text-slate-400 font-bold uppercase tracking-wider">
                  Freight & Extra Charges Reconciliation
                </div>

                <div className="flex justify-between items-center text-slate-700 font-medium">
                  <span>Base Carrier Freight Agreed</span>
                  <span className="font-bold text-slate-900">
                    ₹{selectedCalc.baseAmount.toLocaleString("en-IN")}
                  </span>
                </div>

                {selectedCalc.tollCharges > 0 && (
                  <div className="flex justify-between items-center text-slate-700 font-medium">
                    <span>Toll Reimbursements</span>
                    <span className="font-bold text-blue-600">
                      + ₹{selectedCalc.tollCharges.toLocaleString("en-IN")}
                    </span>
                  </div>
                )}

                {selectedCalc.approvedExtrasList.map((charge: any, idx: number) => (
                  <div key={idx} className="flex justify-between items-center text-slate-700 font-medium">
                    <span>
                      Extra: {charge.chargeType}
                      {charge.description ? ` (${charge.description})` : ""}
                    </span>
                    <span className="font-bold text-purple-600">
                      + ₹{(Number(charge.amount) || 0).toLocaleString("en-IN")}
                    </span>
                  </div>
                ))}

                <div className="flex justify-between items-center pt-2 border-t border-slate-200 font-bold text-slate-900">
                  <span>Gross Vendor Payable</span>
                  <span>₹{selectedCalc.grossPayable.toLocaleString("en-IN")}</span>
                </div>

                {/* Advances Section */}
                <div className="border-t border-slate-200/80 pt-3 space-y-1.5">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      Advance Payments Deducted
                    </span>
                    {selectedCalc.advanceAgreed > 0 && selectedCalc.advanceDisbursed === 0 && (
                      <Link
                        href="/trips/advance-payment"
                        className="text-[10px] font-bold text-amber-700 underline hover:text-amber-800"
                      >
                        Unpaid in Advance Desk →
                      </Link>
                    )}
                  </div>

                  {selectedCalc.advancePayments.length > 0 ? (
                    selectedCalc.advancePayments.map((p: any, idx: number) => (
                      <div key={idx} className="flex justify-between items-center">
                        <span className="text-slate-600">
                          Advance UTR: <span className="font-mono">{p.utrNumber || "Cash"}</span>
                        </span>
                        <span className="font-bold text-red-600">
                          - ₹{Number(p.amount).toLocaleString("en-IN")}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="flex justify-between items-center">
                      <span className="text-slate-600">Agreed Advance on Trip</span>
                      <span className="font-bold text-red-600">
                        - ₹{selectedCalc.advanceAgreed.toLocaleString("en-IN")}
                      </span>
                    </div>
                  )}
                </div>

                {/* TDS & Deductions Controls (when unsettled) */}
                {!selectedTrip.isVendorSettled && (
                  <div className="border-t border-slate-200/80 pt-3 space-y-3">
                    <div>
                      <div className="flex justify-between items-center mb-1.5">
                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                          Section 194C TDS Deduction
                        </span>
                        <span className="font-bold text-red-600">
                          - ₹{selectedCalc.tdsAmount.toLocaleString("en-IN")} ({tdsPercent}%)
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {[0, 1, 2].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => setTdsPercent(pct)}
                            className={`py-1.5 rounded-lg text-[11px] font-bold border transition-all ${
                              tdsPercent === pct
                                ? "bg-slate-900 text-white border-slate-900"
                                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            {pct === 0
                              ? "0% Exempt"
                              : pct === 1
                              ? "1% Individual"
                              : "2% Company"}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Shortage / Damage Deduction (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={deductionAmount}
                        onChange={(e) => setDeductionAmount(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-blue-500"
                        placeholder="0"
                      />
                    </div>
                  </div>
                )}

                {/* Final Net Balance */}
                <div className="flex justify-between items-end border-t border-slate-200 pt-3">
                  <span className="text-slate-600 font-bold uppercase text-[11px] tracking-wider">
                    {selectedTrip.isVendorSettled ? "Final Amount Settled" : "Net Bank Payout Due"}
                  </span>
                  <span className="font-black text-emerald-600 text-2xl leading-none">
                    ₹
                    {(selectedTrip.isVendorSettled
                      ? selectedCalc.finalPaid > 0
                        ? selectedCalc.finalPaid
                        : Math.max(0, selectedCalc.balanceDue)
                      : selectedCalc.netPayable
                    ).toLocaleString("en-IN")}
                  </span>
                </div>

                {/* Print & Remittance Actions */}
                <div className="pt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="flex-1 bg-white border border-slate-200 text-slate-700 font-bold py-2 px-3 rounded-xl hover:bg-slate-50 transition-all text-xs flex items-center justify-center gap-1.5 shadow-2xs"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print Report
                  </button>
                  {selectedTrip.isVendorSettled && selectedTrip.vendor?.phone && (
                    <button
                      type="button"
                      onClick={() =>
                        sendWhatsAppRemittance(
                          selectedTrip,
                          selectedCalc.finalPaid > 0
                            ? selectedCalc.finalPaid
                            : Math.max(0, selectedCalc.balanceDue),
                          selectedCalc.finalPayments[0]?.utrNumber
                        )
                      }
                      className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2 px-3 rounded-xl transition-all text-xs flex items-center justify-center gap-1.5 shadow-2xs"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> WhatsApp Receipt
                    </button>
                  )}
                </div>
              </div>

              {/* Payment UTR Input (unsettled) OR Settled Details */}
              {selectedTrip.isVendorSettled ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-bold text-emerald-800">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Settlement Completed</span>
                  </div>
                  {selectedCalc.finalPayments.map((p: any, i: number) => (
                    <div key={i} className="text-emerald-700 flex justify-between font-medium">
                      <span>UTR: {p.utrNumber || "Recorded"}</span>
                      <span>
                        ₹{Number(p.amount).toLocaleString("en-IN")} on{" "}
                        {new Date(p.paymentDate || p.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 pb-2">
                    Bank Transfer Details
                  </h3>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Bank Reference / UTR Number *
                    </label>
                    <input
                      required
                      type="text"
                      value={utr}
                      onChange={(e) => setUtr(e.target.value)}
                      placeholder="e.g. HDFC000123456"
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 text-sm bg-white text-slate-900 font-mono font-bold uppercase outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Settlement Remarks (Optional)
                    </label>
                    <input
                      type="text"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="e.g. Final NEFT payout after clean POD"
                      className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-xs bg-white text-slate-800 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
              )}
            </form>
          )}
        </div>

        <div className="p-5 border-t border-slate-100 bg-white flex gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setIsPanelOpen(false)}
            className="flex-1 bg-white border border-slate-200 text-slate-700 font-bold py-3 rounded-xl hover:bg-slate-50 transition-colors text-xs sm:text-sm"
          >
            Close
          </button>

          {!selectedTrip?.isVendorSettled && (
            <button
              type="submit"
              form="settlement-form"
              disabled={submitting || !utr.trim()}
              className="flex-[2] bg-slate-900 text-white font-bold py-3 px-6 rounded-xl hover:bg-slate-800 transition-all shadow-lg flex justify-center items-center gap-2 text-xs sm:text-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <CheckCircle className="w-4 h-4 text-emerald-400" />
                  Confirm Payout (₹{(selectedCalc?.netPayable || 0).toLocaleString("en-IN")})
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
