"use client";

import { useEffect, useState, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  fetchApi,
  generateInvoiceEInvoice,
  createRazorpayInvoiceOrder,
  verifyRazorpayInvoicePayment,
} from "@/lib/api";
import { openRazorpayCheckout } from "@/lib/razorpay";
import { toast } from "sonner";
import { ProtoTable, Td } from "@/components/PrototypeUI";
import { 
  Loader2, FileText, CheckSquare, Square, FilePlus, Search, Grid, List, 
  Plus, X, User, MessageCircle, CheckCircle, Clock, AlertTriangle, 
  DollarSign, Printer, RefreshCw, ArrowRight, ShieldCheck, CreditCard
} from "lucide-react";
import Link from "next/link";

type InvoiceStatusFilter = "ALL" | "UNPAID" | "OVERDUE" | "PAID";

function CustomerInvoicingContent() {
  const searchParams = useSearchParams();
  const queryCustomerId = searchParams.get("customerId");

  const [customers, setCustomers] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<InvoiceStatusFilter>("ALL");
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  
  // Side Panel State for Creating Invoices
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<number | "">("");
  const [unbilledTrips, setUnbilledTrips] = useState<any[]>([]);
  const [loadingUnbilled, setLoadingUnbilled] = useState(false);
  const [selectedTrips, setSelectedTrips] = useState<number[]>([]);
  const [customRates, setCustomRates] = useState<Record<number, number>>({});
  const [generating, setGenerating] = useState(false);
  const [payingInvoiceId, setPayingInvoiceId] = useState<number | null>(null);
  const [generatingIrnId, setGeneratingIrnId] = useState<number | null>(null);

  useEffect(() => {
    loadBaseData();
  }, []);

  // When navigated with ?customerId=123, open the panel and select that customer
  useEffect(() => {
    if (queryCustomerId && customers.length > 0) {
      const custId = Number(queryCustomerId);
      if (!isNaN(custId)) {
        setSelectedCustomer(custId);
        setIsPanelOpen(true);
      }
    }
  }, [queryCustomerId, customers]);

  const loadBaseData = async () => {
    setLoading(true);
    try {
      const [custData, invData] = await Promise.all([
        fetchApi("/Customers"),
        fetchApi("/Finance/invoices")
      ]);
      setCustomers(Array.isArray(custData) ? custData : []);
      setInvoices(Array.isArray(invData) ? invData : []);
    } catch (error) {
      console.error("Failed to load invoice base data:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedCustomer) {
      loadUnbilledTrips(selectedCustomer as number);
    } else {
      setUnbilledTrips([]);
      setSelectedTrips([]);
      setCustomRates({});
    }
  }, [selectedCustomer]);

  const loadUnbilledTrips = async (custId: number) => {
    setLoadingUnbilled(true);
    try {
      const data = await fetchApi(`/Finance/unbilled-trips/${custId}`);
      const tripList = Array.isArray(data) ? data : [];
      setUnbilledTrips(tripList);
      
      // Auto-select all unbilled trips by default for convenience
      setSelectedTrips(tripList.map((t: any) => t.id));

      const ratesMap: Record<number, number> = {};
      tripList.forEach((t: any) => {
        const base = (t.customerRate && t.customerRate > 0)
          ? t.customerRate
          : ((t.indent?.customerRate && t.indent.customerRate > 0) ? t.indent.customerRate : (t.freightCharges || 0));
        const addChargesSum = (t.additionalCharges || [])
          .filter((c: any) => c.billableToCustomer && (c.status === "Approved" || !c.status))
          .reduce((acc: number, c: any) => acc + (Number(c.amount) || 0), 0);
        ratesMap[t.id] = base + (t.tollCharges || 0) + addChargesSum;
      });
      setCustomRates(ratesMap);
    } catch (e) {
      console.error("Failed to load unbilled trips:", e);
      setUnbilledTrips([]);
      setSelectedTrips([]);
    } finally {
      setLoadingUnbilled(false);
    }
  };

  // Financial KPI Metrics
  const metrics = useMemo(() => {
    let totalBilled = 0;
    let unpaidTotal = 0;
    let unpaidCount = 0;
    let overdueTotal = 0;
    let overdueCount = 0;
    let paidTotal = 0;
    let paidCount = 0;

    const now = new Date();

    invoices.forEach((inv) => {
      const amount = Number(inv.grandTotal) || 0;
      totalBilled += amount;

      const isPaid = inv.status === "Paid";
      const isOverdue = !isPaid && inv.dueDate && new Date(inv.dueDate) < now;

      if (isPaid) {
        paidTotal += amount;
        paidCount++;
      } else if (isOverdue) {
        overdueTotal += amount;
        overdueCount++;
        unpaidTotal += amount;
        unpaidCount++;
      } else {
        unpaidTotal += amount;
        unpaidCount++;
      }
    });

    return {
      totalBilled,
      allCount: invoices.length,
      unpaidTotal,
      unpaidCount,
      overdueTotal,
      overdueCount,
      paidTotal,
      paidCount,
    };
  }, [invoices]);

  // Filtered Invoices
  const filteredInvoices = useMemo(() => {
    const now = new Date();
    return invoices.filter((inv) => {
      // Status filter
      if (statusFilter === "UNPAID") {
        if (inv.status === "Paid") return false;
      }
      if (statusFilter === "OVERDUE") {
        if (inv.status === "Paid" || !inv.dueDate || new Date(inv.dueDate) >= now) return false;
      }
      if (statusFilter === "PAID") {
        if (inv.status !== "Paid") return false;
      }

      // Search query
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        inv.invoiceNumber?.toLowerCase().includes(q) ||
        inv.customer?.name?.toLowerCase().includes(q) ||
        inv.customer?.gstin?.toLowerCase().includes(q) ||
        inv.status?.toLowerCase().includes(q) ||
        inv.grandTotal?.toString().includes(q)
      );
    });
  }, [invoices, statusFilter, searchQuery]);

  const toggleTripSelection = (tripId: number) => {
    if (selectedTrips.includes(tripId)) {
      setSelectedTrips(selectedTrips.filter(id => id !== tripId));
    } else {
      setSelectedTrips([...selectedTrips, tripId]);
    }
  };

  const toggleAll = () => {
    if (selectedTrips.length === unbilledTrips.length) {
      setSelectedTrips([]);
    } else {
      setSelectedTrips(unbilledTrips.map(t => t.id));
    }
  };

  // Live tax calculations for drawer
  const drawerPricing = useMemo(() => {
    const subtotal = selectedTrips.reduce((sum, id) => sum + (customRates[id] || 0), 0);
    const gstRate = 0.18; // 18% standard GST on transport
    const gstAmount = Math.round(subtotal * gstRate);
    const grandTotal = subtotal + gstAmount;

    return {
      subtotal,
      cgst: Math.round(gstAmount / 2),
      sgst: Math.round(gstAmount / 2),
      gstAmount,
      grandTotal,
    };
  }, [selectedTrips, customRates]);

  const handleGenerateInvoice = async () => {
    if (selectedTrips.length === 0) {
      alert("Please select at least one trip to invoice.");
      return;
    }
    setGenerating(true);
    try {
      const res = await fetchApi("/Finance/invoice", {
        method: "POST",
        body: JSON.stringify({ 
          tripIds: selectedTrips,
          customRates: customRates 
        })
      });
      setIsPanelOpen(false);
      setSelectedCustomer("");
      alert("✅ Tax Invoice successfully generated and logged in finance ledger!");
      loadBaseData();
    } catch (e: any) {
      console.error("Failed to generate invoice:", e);
      alert(e?.message || "Failed to generate invoice.");
    } finally {
      setGenerating(false);
    }
  };

  const handleSendInvoiceWhatsApp = async (invoiceId: number, customerName?: string) => {
    try {
      const res = await fetchApi(`/Finance/invoices/${invoiceId}/send-whatsapp`, {
        method: "POST"
      });
      if (res?.success || res?.status === "Delivered" || res?.status === "Sent") {
        alert(`💬 Tax Invoice dispatched directly to ${customerName || 'Customer'} accounts team via WhatsApp!`);
      } else {
        alert(res?.errorMessage || "WhatsApp invoice dispatched.");
      }
    } catch (e: any) {
      alert(e.message || "Failed to dispatch WhatsApp invoice.");
    }
  };

  const handleMarkPaid = async (id: number) => {
    if (!confirm("Confirm marking this invoice as Paid? This will record full collection in receivables.")) return;
    setPayingInvoiceId(id);
    try {
      await fetchApi(`/Finance/invoices/${id}/pay`, { method: "POST" });
      setInvoices(prev => prev.map(inv => inv.id === id ? { ...inv, status: "Paid", paymentMethod: "Manual" } : inv));
      toast.success("Invoice marked as Paid! Receivables updated.");
    } catch (e) {
      console.error(e);
      toast.error("Failed to mark invoice as paid.");
    } finally {
      setPayingInvoiceId(null);
    }
  };

  const handleRazorpayInvoicePay = async (inv: any) => {
    setPayingInvoiceId(inv.id);
    try {
      const order = await createRazorpayInvoiceOrder(inv.id);
      await openRazorpayCheckout({
        keyId: order.keyId,
        orderId: order.orderId,
        amountPaise: order.amountPaise,
        currency: order.currency || "INR",
        name: "LogiPulse Freight Billing",
        description: `Tax Invoice ${inv.invoiceNumber} (${inv.customer?.name || "Customer"})`,
        prefill: order.prefill,
        onSuccess: async (rzpRes) => {
          const verified = await verifyRazorpayInvoicePayment(inv.id, {
            razorpayOrderId: rzpRes.razorpay_order_id,
            razorpayPaymentId: rzpRes.razorpay_payment_id,
            razorpaySignature: rzpRes.razorpay_signature,
          });
          setInvoices(prev =>
            prev.map(item =>
              item.id === inv.id
                ? { ...item, status: "Paid", paymentMethod: "Razorpay", paymentReference: verified?.paymentReference || rzpRes.razorpay_payment_id }
                : item
            )
          );
          toast.success(`Invoice ${inv.invoiceNumber} paid via Razorpay!`);
        },
        onError: (msg) => toast.error(msg),
      });
    } catch (e: any) {
      toast.error(e?.message || "Failed to initiate Razorpay invoice payment.");
    } finally {
      setPayingInvoiceId(null);
    }
  };

  const handleGenerateEInvoice = async (inv: any) => {
    setGeneratingIrnId(inv.id);
    try {
      const updated = await generateInvoiceEInvoice(inv.id);
      setInvoices(prev => prev.map(item => item.id === inv.id ? { ...item, ...updated } : item));
      alert(`✅ GST e-Invoice IRN generated for ${inv.invoiceNumber}!\nIRN: ${updated.irnNumber}`);
    } catch (e: any) {
      alert(e?.message || "Failed to generate GST e-Invoice IRN");
    } finally {
      setGeneratingIrnId(null);
    }
  };

  return (
    <div className="relative min-h-full flex flex-col space-y-4">
      {/* HEADER SECTION */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-1 shrink-0">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-disp font-bold text-2xl sm:text-[28px] text-slate-900 tracking-tight leading-tight">Customer Invoices & Billing</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              Finance & Tax Control
            </span>
          </div>
          <p className="text-xs sm:text-[14px] text-slate-500 mt-1 font-medium">
            Generate GST tax invoices for closed trips, track customer receivables, and record collections.
          </p>
        </div>
        
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <button 
            onClick={() => {
              setSelectedCustomer("");
              setUnbilledTrips([]);
              setSelectedTrips([]);
              setIsPanelOpen(true);
            }}
            className="bg-blue-600 hover:bg-blue-700 text-white px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-[13px] font-bold transition-all shadow-md shadow-blue-600/20 flex items-center justify-center gap-2 shrink-0"
          >
            <Plus className="w-4 h-4" />
            + Generate Tax Invoice
          </button>

          <div className="relative flex items-center flex-1 sm:flex-initial">
            <Search className="w-[16px] h-[16px] text-slate-400 absolute left-[14px] top-1/2 -translate-y-1/2 pointer-events-none" />
            <input 
              type="text" 
              placeholder="Search by invoice #, customer..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full sm:w-[240px] md:w-[280px] h-[40px] bg-white border border-slate-200 rounded-[12px] pl-[40px] pr-[34px] text-xs sm:text-[13px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all shadow-sm"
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
            onClick={loadBaseData}
            title="Refresh Invoices"
            className="p-2.5 bg-white border border-slate-200 rounded-[12px] text-slate-600 hover:text-blue-600 hover:bg-slate-50 transition-colors shadow-sm"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-600' : ''}`} />
          </button>
          
          <div className="flex bg-white border border-slate-200 rounded-[12px] p-1 shadow-sm shrink-0">
            <button 
              onClick={() => setViewMode('list')} 
              className={`p-1.5 rounded-[8px] transition-colors ${viewMode === 'list' ? 'bg-slate-100 text-slate-800 shadow-sm' : 'text-slate-400 hover:text-slate-800'}`}
              title="List View"
            >
              <List className="w-4 h-4" />
            </button>
            <button 
              onClick={() => setViewMode('grid')} 
              className={`p-1.5 rounded-[8px] transition-colors ${viewMode === 'grid' ? 'bg-slate-100 text-slate-800 shadow-sm' : 'text-slate-400 hover:text-slate-800'}`}
              title="Card View"
            >
              <Grid className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* FINANCIAL OVERVIEW CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 shrink-0">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Total Billed</span>
            <FileText className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900">
            ₹{metrics.totalBilled.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium">
            Across {metrics.allCount} generated invoices
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-amber-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Pending Collection</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-amber-600">
            ₹{metrics.unpaidTotal.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium">
            {metrics.unpaidCount} unpaid invoices awaiting settlement
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-red-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Overdue Invoices</span>
            <AlertTriangle className="w-4 h-4 text-red-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-red-600">
            ₹{metrics.overdueTotal.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium">
            {metrics.overdueCount} invoices past 15-day credit period
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-emerald-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Collected & Settled</span>
            <CheckCircle className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-600">
            ₹{metrics.paidTotal.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium">
            {metrics.paidCount} invoices settled in full
          </div>
        </div>
      </div>

      {/* FILTER TABS */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 shrink-0 scrollbar-none">
        <button
          onClick={() => setStatusFilter("ALL")}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
            statusFilter === "ALL"
              ? "bg-slate-900 text-white shadow-sm"
              : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
          }`}
        >
          All Invoices
          <span className={`px-1.5 py-0.2 rounded-full text-[11px] ${statusFilter === "ALL" ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-600"}`}>
            {metrics.allCount}
          </span>
        </button>

        <button
          onClick={() => setStatusFilter("UNPAID")}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
            statusFilter === "UNPAID"
              ? "bg-amber-500 text-white shadow-sm shadow-amber-500/20"
              : "bg-white text-amber-700 hover:bg-amber-50 border border-amber-200"
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          Pending Payment
          <span className={`px-1.5 py-0.2 rounded-full text-[11px] ${statusFilter === "UNPAID" ? "bg-amber-600 text-white" : "bg-amber-100 text-amber-800"}`}>
            {metrics.unpaidCount}
          </span>
        </button>

        <button
          onClick={() => setStatusFilter("OVERDUE")}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
            statusFilter === "OVERDUE"
              ? "bg-red-600 text-white shadow-sm shadow-red-600/20"
              : "bg-white text-red-700 hover:bg-red-50 border border-red-200"
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          Overdue
          <span className={`px-1.5 py-0.2 rounded-full text-[11px] ${statusFilter === "OVERDUE" ? "bg-red-700 text-white" : "bg-red-100 text-red-800"}`}>
            {metrics.overdueCount}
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
          <CheckCircle className="w-3.5 h-3.5" />
          Paid & Settled
          <span className={`px-1.5 py-0.2 rounded-full text-[11px] ${statusFilter === "PAID" ? "bg-emerald-700 text-white" : "bg-emerald-100 text-emerald-800"}`}>
            {metrics.paidCount}
          </span>
        </button>
      </div>

      {/* MAIN VIEW: LIST OR GRID */}
      {viewMode === 'list' ? (
        <div className="bg-white border border-slate-200 rounded-[16px] overflow-hidden shadow-sm flex-1 flex flex-col">
          <div className="overflow-auto flex-1">
            <ProtoTable headers={["INVOICE NO.", "DATE", "CUSTOMER", "DUE DATE", "AMOUNT (INC. GST)", "STATUS", "ACTIONS"]}>
              {loading ? (
                <tr>
                  <Td colSpan={7} className="text-center py-16">
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <Loader2 className="w-10 h-10 mb-3 animate-spin text-slate-300" />
                      <span className="text-[14px] font-medium">Loading Invoices...</span>
                    </div>
                  </Td>
                </tr>
              ) : filteredInvoices.length === 0 ? (
                <tr>
                  <Td colSpan={7} className="text-center py-20">
                    <div className="flex flex-col items-center justify-center">
                      <div className="w-16 h-16 bg-blue-50 rounded-full flex items-center justify-center mb-4 border border-blue-100">
                        <FileText className="w-8 h-8 text-blue-500" />
                      </div>
                      <h3 className="text-[16px] font-bold text-slate-800 mb-1">
                        {searchQuery ? "No matching invoices found" : "No Invoices in this Filter"}
                      </h3>
                      <p className="text-[14px] text-slate-500 max-w-sm mx-auto mb-4">
                        {searchQuery 
                          ? `No invoices matched "${searchQuery}".` 
                          : "Generate an invoice for closed unbilled trips using the button above."}
                      </p>
                      {(searchQuery || statusFilter !== "ALL") && (
                        <button
                          onClick={() => { setSearchQuery(""); setStatusFilter("ALL"); }}
                          className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs px-4 py-2 rounded-xl transition-all"
                        >
                          Reset Filters
                        </button>
                      )}
                    </div>
                  </Td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => {
                  const isPaid = inv.status === "Paid";
                  const isOverdue = !isPaid && inv.dueDate && new Date(inv.dueDate) < new Date();

                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 last:border-0">
                      <Td className="font-mono text-[13px] font-bold text-blue-600">
                        <Link href={`/invoices/${inv.id}/pdf`} target="_blank" className="hover:underline flex items-center gap-1">
                          {inv.invoiceNumber}
                        </Link>
                      </Td>
                      <Td className="font-medium text-slate-600 text-xs">
                        {new Date(inv.invoiceDate || inv.createdAt).toLocaleDateString()}
                      </Td>
                      <Td className="font-bold text-slate-800 text-[13px]">
                        <div>{inv.customer?.name || "Customer"}</div>
                        {inv.customer?.code && (
                          <div className="text-[11px] font-mono text-slate-400 font-normal">{inv.customer.code}</div>
                        )}
                        {inv.irnNumber && (
                          <div className="text-[10px] font-mono text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded inline-block mt-1">
                            IRN Verified · Ack {inv.ackNumber || "OK"}
                          </div>
                        )}
                      </Td>
                      <Td className="text-xs">
                        {inv.dueDate ? (
                          <span className={`font-semibold ${isOverdue ? 'text-red-600 font-bold' : 'text-slate-600'}`}>
                            {new Date(inv.dueDate).toLocaleDateString()}
                            {isOverdue && <span className="block text-[10px] text-red-500 font-normal">Overdue</span>}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </Td>
                      <Td className="font-black text-slate-900 text-[14px]">
                        ₹{Number(inv.grandTotal || 0).toLocaleString('en-IN')}
                        <span className="block text-[10px] text-slate-400 font-normal">Incl. 18% GST</span>
                      </Td>
                      <Td>
                        {isPaid ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle className="w-3 h-3" /> Paid
                          </span>
                        ) : isOverdue ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
                            <AlertTriangle className="w-3 h-3" /> Overdue
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            <Clock className="w-3 h-3" /> Pending
                          </span>
                        )}
                      </Td>
                      <Td>
                        <div className="flex items-center gap-2">
                          <Link 
                            href={`/invoices/${inv.id}/pdf`}
                            target="_blank"
                            className="bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm"
                            title="Open printable tax invoice PDF"
                          >
                            <FileText className="w-3.5 h-3.5 text-slate-500" /> PDF
                          </Link>

                          {!inv.irnNumber && (
                            <button
                              onClick={() => handleGenerateEInvoice(inv)}
                              disabled={generatingIrnId === inv.id}
                              className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1 disabled:opacity-50"
                              title="Generate GST e-Invoice IRN & QR code"
                            >
                              {generatingIrnId === inv.id ? (
                                <Loader2 className="w-3 h-3 animate-spin text-indigo-600" />
                              ) : (
                                <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                              )}
                              e-Invoice
                            </button>
                          )}

                          <button 
                            onClick={() => handleSendInvoiceWhatsApp(inv.id, inv.customer?.name)}
                            className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5"
                            title={`Send invoice details directly to ${inv.customer?.name} via WhatsApp`}
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-emerald-600" /> WhatsApp
                          </button>

                          {!isPaid && (
                            <>
                              <button
                                onClick={() => handleRazorpayInvoicePay(inv)}
                                disabled={payingInvoiceId === inv.id}
                                className="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1 disabled:opacity-50"
                                title="Collect online payment via Razorpay Checkout"
                              >
                                {payingInvoiceId === inv.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <CreditCard className="w-3.5 h-3.5" />
                                )}
                                Pay Online
                              </button>
                              <button 
                                onClick={() => handleMarkPaid(inv.id)}
                                disabled={payingInvoiceId === inv.id}
                                className="bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1 disabled:opacity-50"
                                title="Record offline/manual payment collection"
                              >
                                <DollarSign className="w-3.5 h-3.5 text-blue-600" />
                                Mark Paid
                              </button>
                            </>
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
      ) : (
        /* GRID CARDS VIEW */
        <div className="flex flex-col min-h-0 flex-1">
          {loading ? (
            <div className="flex justify-center p-16">
              <Loader2 className="animate-spin text-blue-600 w-8 h-8" />
            </div>
          ) : filteredInvoices.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-20 flex flex-col items-center justify-center text-center mt-2">
              <FileText className="w-12 h-12 text-slate-300 mb-3" />
              <h3 className="text-base font-bold text-slate-800 mb-1">No Invoices Found</h3>
              <p className="text-xs text-slate-500 max-w-sm mb-4">No invoices match your current filter parameters.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredInvoices.map((inv) => {
                const isPaid = inv.status === "Paid";
                const isOverdue = !isPaid && inv.dueDate && new Date(inv.dueDate) < new Date();

                return (
                  <div key={inv.id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col">
                    <div className="bg-slate-50/80 p-4 border-b border-slate-100 flex justify-between items-center">
                      <div>
                        <div className="font-mono font-bold text-blue-600 text-sm">
                          {inv.invoiceNumber}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          Issued: {new Date(inv.invoiceDate || inv.createdAt).toLocaleDateString()}
                        </div>
                      </div>
                      <div>
                        {isPaid ? (
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Paid
                          </span>
                        ) : isOverdue ? (
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
                            Overdue
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            Pending
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="p-4 flex-1">
                      <div className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-1">Billed To</div>
                      <div className="text-sm font-bold text-slate-800">{inv.customer?.name || "Customer"}</div>
                      {inv.customer?.gstin && (
                        <div className="text-xs text-slate-500 font-mono mt-0.5">GSTIN: {inv.customer.gstin}</div>
                      )}

                      <div className="mt-4 pt-3 border-t border-slate-100 flex justify-between items-end">
                        <div>
                          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total (Inc. GST)</div>
                          <div className="text-xl font-black text-slate-900 mt-0.5">
                            ₹{Number(inv.grandTotal || 0).toLocaleString('en-IN')}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Due Date</div>
                          <div className={`text-xs font-semibold mt-0.5 ${isOverdue ? 'text-red-600 font-bold' : 'text-slate-600'}`}>
                            {inv.dueDate ? new Date(inv.dueDate).toLocaleDateString() : '—'}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="p-3 bg-slate-50/60 border-t border-slate-100 flex items-center gap-2">
                      <Link 
                        href={`/invoices/${inv.id}/pdf`}
                        target="_blank"
                        className="flex-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm"
                      >
                        <FileText className="w-3.5 h-3.5 text-slate-500" /> PDF
                      </Link>

                      <button 
                        onClick={() => handleSendInvoiceWhatsApp(inv.id, inv.customer?.name)}
                        className="flex-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 py-2 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-1"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-emerald-600" /> WhatsApp
                      </button>

                      {!isPaid && (
                        <>
                          <button
                            onClick={() => handleRazorpayInvoicePay(inv)}
                            disabled={payingInvoiceId === inv.id}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-1 disabled:opacity-50"
                            title="Collect online payment via Razorpay Checkout"
                          >
                            {payingInvoiceId === inv.id ? <Loader2 className="w-3 h-3 animate-spin" /> : "Pay"}
                          </button>
                          <button 
                            onClick={() => handleMarkPaid(inv.id)}
                            disabled={payingInvoiceId === inv.id}
                            className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-1 disabled:opacity-50"
                          >
                            {payingInvoiceId === inv.id ? <Loader2 className="w-3 h-3 animate-spin" /> : "Paid"}
                          </button>
                        </>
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
        className={`fixed inset-0 bg-slate-900/30 backdrop-blur-sm z-40 transition-opacity duration-300 ${isPanelOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
        onClick={() => setIsPanelOpen(false)}
      />

      {/* SLIDE-OVER DRAWER: GENERATE NEW TAX INVOICE */}
      <div 
        className={`fixed top-0 right-0 h-full w-full sm:w-[600px] md:w-[700px] max-w-full bg-white shadow-2xl z-50 transform transition-transform duration-300 ease-in-out flex flex-col border-l border-slate-200 ${isPanelOpen ? 'translate-x-0' : 'translate-x-full'}`}
      >
        <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <FilePlus className="w-5 h-5 text-blue-600" /> Generate Tax Invoice
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                18% GST Transport Bill
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1 font-medium">
              Select a customer, consolidate unbilled closed trips, and verify taxable amounts.
            </p>
          </div>
          <button 
            onClick={() => setIsPanelOpen(false)}
            className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto flex flex-col">
          {/* Customer Selector */}
          <div className="p-6 border-b border-slate-100 shrink-0 bg-white">
            <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
              1. Select Customer to Bill
            </label>
            <div className="relative">
              <User className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <select 
                value={selectedCustomer}
                onChange={(e) => setSelectedCustomer(e.target.value ? Number(e.target.value) : "")}
                className="w-full border border-slate-300 rounded-xl pl-10 pr-4 py-3 text-[14px] bg-white text-slate-900 font-bold outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm appearance-none"
              >
                <option value="" disabled>-- Choose a customer to bill --</option>
                {customers.map(c => (
                  <option key={c.id} value={c.id}>{c.name} ({c.code || `ID ${c.id}`})</option>
                ))}
              </select>
            </div>
          </div>

          {/* Unbilled Trips Section */}
          <div className="p-6 flex-1 flex flex-col">
            <div className="flex justify-between items-center mb-3">
              <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                2. Select Closed Trips & Adjust Billable Rates
              </label>
              <span className="text-[11px] text-blue-600 font-semibold bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                Rate Override Active
              </span>
            </div>
            
            {selectedCustomer === "" ? (
              <div className="flex-1 flex flex-col items-center justify-center text-slate-400 py-12">
                <FileText className="w-12 h-12 mb-3 text-slate-200" />
                <p className="text-sm font-medium max-w-[260px] text-center">
                  Select a customer above to view their unbilled verified trips.
                </p>
              </div>
            ) : loadingUnbilled ? (
              <div className="flex-1 flex flex-col items-center justify-center text-slate-400 py-12">
                <Loader2 className="w-8 h-8 animate-spin text-blue-600 mb-2" />
                <p className="text-xs font-semibold text-slate-500">Fetching unbilled trips...</p>
              </div>
            ) : unbilledTrips.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-slate-400 py-12">
                <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mb-3">
                  <CheckCircle className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-slate-800 mb-1">All Caught Up!</p>
                <p className="text-xs font-medium max-w-[280px] text-center text-slate-500">
                  There are no unbilled trips awaiting invoice for this customer. Any trip must have its POD approved and marked Closed first.
                </p>
              </div>
            ) : (
              <div className="flex-1 border border-slate-200 rounded-2xl overflow-hidden flex flex-col shadow-sm">
                <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex justify-between items-center shrink-0">
                  <button 
                    onClick={toggleAll} 
                    className="flex items-center gap-2 text-xs font-bold text-slate-700 hover:text-blue-600 transition-colors"
                  >
                    {selectedTrips.length === unbilledTrips.length ? (
                      <CheckSquare className="w-4 h-4 text-blue-600" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400" />
                    )}
                    Select All ({unbilledTrips.length})
                  </button>
                  <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-full border border-blue-200">
                    {selectedTrips.length} Selected
                  </span>
                </div>
                
                <div className="flex-1 overflow-y-auto divide-y divide-slate-100 bg-white">
                  {unbilledTrips.map(trip => {
                    const baseFreight = (trip.customerRate && trip.customerRate > 0)
                      ? trip.customerRate
                      : ((trip.indent?.customerRate && trip.indent.customerRate > 0) ? trip.indent.customerRate : (trip.freightCharges || 0));
                    const addCharges = trip.additionalCharges || [];
                    const isSelected = selectedTrips.includes(trip.id);

                    return (
                      <label key={trip.id} className={`flex items-start gap-3.5 p-4 hover:bg-slate-50/80 cursor-pointer transition-colors group ${isSelected ? 'bg-blue-50/20' : ''}`}>
                        <div className="mt-1">
                          <input 
                            type="checkbox" 
                            className="hidden"
                            checked={isSelected}
                            onChange={() => toggleTripSelection(trip.id)}
                          />
                          {isSelected ? (
                            <CheckSquare className="w-5 h-5 text-blue-600" />
                          ) : (
                            <Square className="w-5 h-5 text-slate-300 group-hover:text-slate-400" />
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-center mb-1.5 gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
                                {trip.id >= 1000 ? `TRP-${trip.id}` : `TRP-${1000 + trip.id}`}
                              </span>
                              {!trip.vendorId ? (
                                <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold px-1.5 py-0.5 rounded">
                                  Own Fleet
                                </span>
                              ) : (
                                <span className="bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-bold px-1.5 py-0.5 rounded">
                                  Market Vendor
                                </span>
                              )}
                            </div>

                            {/* Editable Billable Freight Field */}
                            <div className="flex items-center gap-1.5 bg-white border border-blue-300 rounded-lg px-2.5 py-1 shadow-sm" onClick={(e) => e.stopPropagation()}>
                              <span className="text-xs font-bold text-blue-600">Rate ₹</span>
                              <input 
                                type="number"
                                value={customRates[trip.id] ?? 0}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  setCustomRates(prev => ({ ...prev, [trip.id]: val }));
                                }}
                                className="w-24 bg-transparent font-black text-slate-900 text-xs text-right outline-none focus:text-blue-700"
                                placeholder="Rate"
                              />
                            </div>
                          </div>

                          {/* Route description */}
                          <div className="text-xs font-medium text-slate-700 flex items-center gap-1.5 flex-wrap">
                            <span>{trip.indent?.source || "Source"}</span>
                            <span className="text-slate-300">→</span>
                            {trip.indent?.warehouseLocation && (
                              <>
                                <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                  {trip.indent.warehouseLocation} (Hub)
                                </span>
                                <span className="text-slate-300">→</span>
                              </>
                            )}
                            <span>{trip.indent?.destination || "Destination"}</span>
                          </div>
                          
                          {/* Charges breakdown pills */}
                          <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap gap-1.5 text-[10px]">
                            <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-medium">
                              Base: ₹{baseFreight.toLocaleString('en-IN')}
                            </span>
                            {trip.tollCharges > 0 && (
                              <span className="bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded font-medium">
                                Toll: +₹{trip.tollCharges}
                              </span>
                            )}
                            {addCharges.map((ac: any, idx: number) => (
                              <span key={idx} className="bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 rounded font-medium">
                                {ac.chargeType || 'Extra'}: +₹{ac.amount}
                              </span>
                            ))}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* GST TAX & TOTAL BOTTOM SUMMARY BAR */}
        <div className="p-6 border-t border-slate-200 bg-slate-50 shrink-0 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs">
            <div className="flex justify-between items-center text-slate-600">
              <span>Taxable Freight Subtotal ({selectedTrips.length} Trips):</span>
              <span className="font-bold text-slate-900">₹{drawerPricing.subtotal.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between items-center text-slate-600">
              <span>CGST (9%) + SGST (9%) / IGST (18%):</span>
              <span className="font-bold text-slate-900">+₹{drawerPricing.gstAmount.toLocaleString('en-IN')}</span>
            </div>
            <div className="pt-2 border-t border-slate-200 flex justify-between items-center text-sm">
              <span className="font-bold text-slate-900">Grand Total Invoice Payable:</span>
              <span className="font-black text-blue-600 text-base">₹{drawerPricing.grandTotal.toLocaleString('en-IN')}</span>
            </div>
          </div>

          <button 
            onClick={handleGenerateInvoice}
            disabled={selectedTrips.length === 0 || generating}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 px-6 rounded-xl transition-all shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {generating ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <FilePlus className="w-5 h-5" />
            )}
            Generate Tax Invoice for {selectedTrips.length} Selected Trips
          </button>
        </div>
      </div>
    </div>
  );
}

export default function CustomerInvoicingDashboard() {
  return (
    <Suspense fallback={
      <div className="min-h-[400px] flex flex-col items-center justify-center text-slate-400">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600 mb-2" />
        <span className="text-sm font-semibold">Loading Customer Billing & Invoices...</span>
      </div>
    }>
      <CustomerInvoicingContent />
    </Suspense>
  );
}
