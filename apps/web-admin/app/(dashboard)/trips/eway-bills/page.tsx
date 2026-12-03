"use client";

import { useEffect, useMemo, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  getEwayBills,
  updateTripEwayBill,
  extendTripEwayBill,
  uploadTripDocument,
  getBackendOrigin,
} from "@/lib/api";
import { ProtoTable, Td, Badge } from "@/components/PrototypeUI";
import {
  ShieldCheck,
  Search,
  RefreshCw,
  AlertTriangle,
  Clock,
  CheckCircle2,
  XCircle,
  Truck,
  FileText,
  Printer,
  Upload,
  ExternalLink,
  X,
  CalendarClock,
  Calculator,
  History,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";

type ComplianceFilter =
  | "ALL"
  | "MissingMandatory"
  | "ExpiringSoon"
  | "Expired"
  | "PartBPending"
  | "PendingEntry"
  | "Active";

function toDateTimeLocal(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function getDefaultExpiryLocal(baseIso?: string | null, distanceKm?: number): string {
  const base = baseIso ? new Date(baseIso) : new Date();
  const validDays = Math.max(1, Math.ceil((distanceKm || 200) / 200));
  const exp = new Date(base.getTime());
  exp.setDate(exp.getDate() + validDays);
  exp.setHours(23, 59, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${exp.getFullYear()}-${pad(exp.getMonth() + 1)}-${pad(
    exp.getDate()
  )}T${pad(exp.getHours())}:${pad(exp.getMinutes())}`;
}

function EwayBillsContent() {
  const searchParams = useSearchParams();
  const initialTripId = searchParams.get("tripId");

  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<ComplianceFilter>("ALL");

  const [selectedRow, setSelectedRow] = useState<any | null>(null);
  const [drawerTab, setDrawerTab] = useState<"details" | "extend">("details");
  const [saving, setSaving] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);

  const [form, setForm] = useState({
    ewayBillNumber: "",
    ewayBillDocumentNo: "",
    ewayBillConsignmentValue: "",
    ewayBillDistanceKm: "",
    ewayBillGeneratedAt: "",
    ewayBillValidUntil: "",
    ewayBillIrn: "",
    ewayBillPartBStatus: "Updated",
    vehicleNumber: "",
    place: "",
    reason: "",
    ewayBillPdfUrl: "",
  });

  const [extendForm, setExtendForm] = useState({
    validUntil: "",
    reason: "Traffic / Highway Congestion",
    place: "",
    remainingDistanceKm: "",
    vehicleNumber: "",
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await getEwayBills();
      const list = Array.isArray(data) ? data : [];
      setRows(list);
      if (initialTripId) {
        const target = list.find((r) => String(r.id) === String(initialTripId));
        if (target) openDrawer(target, "details");
      }
    } catch (err) {
      console.error("Failed to fetch E-Way Bills:", err);
      toast.error("Failed to load E-Way Bill records");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openDrawer = (row: any, mode: "details" | "extend" = "details") => {
    setSelectedRow(row);
    setDrawerTab(mode);
    const nowLocal = toDateTimeLocal(new Date().toISOString());
    const genLocal = toDateTimeLocal(row.ewayBillGeneratedAt) || nowLocal;
    const validLocal =
      toDateTimeLocal(row.ewayBillValidUntil) ||
      getDefaultExpiryLocal(row.ewayBillGeneratedAt, row.ewayBillDistanceKm || 200);

    setForm({
      ewayBillNumber: row.ewayBillNumber || "",
      ewayBillDocumentNo: row.ewayBillDocumentNo || "",
      ewayBillConsignmentValue:
        row.ewayBillConsignmentValue != null
          ? String(row.ewayBillConsignmentValue)
          : "",
      ewayBillDistanceKm:
        row.ewayBillDistanceKm != null ? String(row.ewayBillDistanceKm) : "",
      ewayBillGeneratedAt: genLocal,
      ewayBillValidUntil: validLocal,
      ewayBillIrn: row.ewayBillIrn || "",
      ewayBillPartBStatus:
        row.ewayBillPartBStatus || (row.vehicleNumber ? "Updated" : "Pending"),
      vehicleNumber: row.vehicleNumber || "",
      place: row.source || "",
      reason: "Dispatch / Part-B Verification",
      ewayBillPdfUrl: row.ewayBillPdfUrl || "",
    });

    const extendedDefault = getDefaultExpiryLocal(
      row.ewayBillValidUntil || new Date().toISOString(),
      200
    );
    setExtendForm({
      validUntil: extendedDefault,
      reason: "Transit Delay / Highway Congestion",
      place: row.source || "",
      remainingDistanceKm: row.ewayBillDistanceKm
        ? String(row.ewayBillDistanceKm)
        : "",
      vehicleNumber: row.vehicleNumber || "",
    });
  };

  const kpis = useMemo(() => {
    const counts = {
      active: 0,
      expiring: 0,
      expired: 0,
      missing: 0,
      partBPending: 0,
    };
    rows.forEach((r) => {
      if (r.complianceStatus === "Active") counts.active++;
      else if (r.complianceStatus === "ExpiringSoon") counts.expiring++;
      else if (r.complianceStatus === "Expired") counts.expired++;
      else if (r.complianceStatus === "MissingMandatory") counts.missing++;
      else if (r.complianceStatus === "PartBPending") counts.partBPending++;
    });
    return counts;
  }, [rows]);

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      if (statusFilter !== "ALL" && r.complianceStatus !== statusFilter) {
        return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        r.tripCode?.toLowerCase().includes(q) ||
        r.lrNumber?.toLowerCase().includes(q) ||
        r.customerName?.toLowerCase().includes(q) ||
        r.customerGstin?.toLowerCase().includes(q) ||
        r.ewayBillNumber?.toLowerCase().includes(q) ||
        r.ewayBillDocumentNo?.toLowerCase().includes(q) ||
        r.ewayBillIrn?.toLowerCase().includes(q) ||
        r.vehicleNumber?.toLowerCase().includes(q) ||
        r.source?.toLowerCase().includes(q) ||
        r.destination?.toLowerCase().includes(q)
      );
    });
  }, [rows, statusFilter, searchQuery]);

  const handleAutoCalcValidity = () => {
    const dist = parseInt(form.ewayBillDistanceKm || "200", 10) || 200;
    const baseIso = form.ewayBillGeneratedAt
      ? new Date(form.ewayBillGeneratedAt).toISOString()
      : new Date().toISOString();
    const calculated = getDefaultExpiryLocal(baseIso, dist);
    setForm((prev) => ({ ...prev, ewayBillValidUntil: calculated }));
    toast.success(`Validity calculated (${Math.max(1, Math.ceil(dist / 200))} day rule for ${dist} km)`);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedRow) return;
    setUploadingPdf(true);
    try {
      const doc = await uploadTripDocument(file, selectedRow.id, "EWayBill");
      if (doc?.fileUrl) {
        setForm((prev) => ({ ...prev, ewayBillPdfUrl: doc.fileUrl }));
        toast.success("E-Way Bill document uploaded! Click Save to confirm.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to upload E-Way Bill file");
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleSaveEwayBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRow) return;
    const cleanEwb = form.ewayBillNumber.replace(/\s+/g, "");
    if (cleanEwb && !/^\d{12}$/.test(cleanEwb)) {
      toast.error("E-Way Bill Number must be exactly 12 numeric digits.");
      return;
    }

    setSaving(true);
    try {
      await updateTripEwayBill(selectedRow.id, {
        ewayBillNumber: cleanEwb,
        ewayBillDocumentNo: form.ewayBillDocumentNo || undefined,
        ewayBillConsignmentValue: form.ewayBillConsignmentValue
          ? Number(form.ewayBillConsignmentValue)
          : undefined,
        ewayBillDistanceKm: form.ewayBillDistanceKm
          ? Number(form.ewayBillDistanceKm)
          : undefined,
        ewayBillGeneratedAt: form.ewayBillGeneratedAt
          ? new Date(form.ewayBillGeneratedAt).toISOString()
          : undefined,
        ewayBillValidUntil: form.ewayBillValidUntil
          ? new Date(form.ewayBillValidUntil).toISOString()
          : undefined,
        ewayBillIrn: form.ewayBillIrn || undefined,
        ewayBillPartBStatus: form.ewayBillPartBStatus,
        vehicleNumber: form.vehicleNumber || undefined,
        place: form.place || undefined,
        reason: form.reason || undefined,
        ewayBillPdfUrl: form.ewayBillPdfUrl || undefined,
      });
      toast.success(`E-Way Bill updated for ${selectedRow.tripCode}`);
      setSelectedRow(null);
      loadData();
    } catch (err: any) {
      toast.error(err?.message || "Failed to save E-Way Bill details");
    } finally {
      setSaving(false);
    }
  };

  const handleExtendValidity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRow) return;
    if (!extendForm.validUntil) {
      toast.error("Please select the extended expiry date & time.");
      return;
    }

    setSaving(true);
    try {
      await extendTripEwayBill(selectedRow.id, {
        validUntil: new Date(extendForm.validUntil).toISOString(),
        reason: extendForm.reason,
        place: extendForm.place,
        remainingDistanceKm: extendForm.remainingDistanceKm
          ? Number(extendForm.remainingDistanceKm)
          : undefined,
        vehicleNumber: extendForm.vehicleNumber || undefined,
      });
      toast.success(`E-Way Bill validity extended for ${selectedRow.tripCode}`);
      setSelectedRow(null);
      loadData();
    } catch (err: any) {
      toast.error(err?.message || "Failed to extend E-Way Bill validity");
    } finally {
      setSaving(false);
    }
  };

  const renderComplianceBadge = (row: any) => {
    switch (row.complianceStatus) {
      case "Active":
        return <Badge color="green">Active &amp; Valid</Badge>;
      case "ExpiringSoon":
        return <Badge color="orange">Expiring (&lt; 12h)</Badge>;
      case "Expired":
        return <Badge color="red">Expired</Badge>;
      case "MissingMandatory":
        return <Badge color="red">Missing (&gt; ₹50k)</Badge>;
      case "PartBPending":
        return <Badge color="purple">Part-B Pending</Badge>;
      default:
        return <Badge color="grey">Not Entered</Badge>;
    }
  };

  const parsedHistory = useMemo(() => {
    if (!selectedRow?.ewayBillVehicleHistoryJson) return [];
    try {
      const parsed = JSON.parse(selectedRow.ewayBillVehicleHistoryJson);
      return Array.isArray(parsed) ? [...parsed].reverse() : [];
    } catch {
      return [];
    }
  }, [selectedRow]);

  return (
    <div className="max-w-[1600px] mx-auto pb-12 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-blue-600" />
            GST E-Way Bill &amp; Part-B Control
          </h1>
          <p className="text-xs sm:text-sm font-medium text-slate-500 mt-1">
            Track 12-digit E-Way Bills, validity countdowns, Part-B vehicle updates, and driver highway copies.
          </p>
        </div>
        <button
          onClick={loadData}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold shadow-sm self-start md:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh Compliance
        </button>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <button
          onClick={() => setStatusFilter(statusFilter === "Active" ? "ALL" : "Active")}
          className={`text-left bg-white p-4 rounded-2xl border transition-all shadow-sm flex items-center justify-between ${
            statusFilter === "Active" ? "border-emerald-500 ring-2 ring-emerald-500/20" : "border-slate-200 hover:border-slate-300"
          }`}
        >
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Active &amp; Valid</p>
            <h3 className="text-2xl font-black text-slate-900 mt-1">{kpis.active}</h3>
            <p className="text-[11px] text-emerald-600 font-semibold mt-0.5">Road compliant</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </button>

        <button
          onClick={() => setStatusFilter(statusFilter === "ExpiringSoon" ? "ALL" : "ExpiringSoon")}
          className={`text-left bg-white p-4 rounded-2xl border transition-all shadow-sm flex items-center justify-between ${
            statusFilter === "ExpiringSoon" ? "border-amber-500 ring-2 ring-amber-500/20" : "border-slate-200 hover:border-slate-300"
          }`}
        >
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Expiring &lt; 12h</p>
            <h3 className="text-2xl font-black text-amber-600 mt-1">{kpis.expiring}</h3>
            <p className="text-[11px] text-amber-600 font-semibold mt-0.5">Extend before midnight</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </button>

        <button
          onClick={() => setStatusFilter(statusFilter === "Expired" ? "ALL" : "Expired")}
          className={`text-left bg-white p-4 rounded-2xl border transition-all shadow-sm flex items-center justify-between ${
            statusFilter === "Expired" ? "border-rose-500 ring-2 ring-rose-500/20" : "border-slate-200 hover:border-slate-300"
          }`}
        >
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Expired EWB</p>
            <h3 className="text-2xl font-black text-rose-600 mt-1">{kpis.expired}</h3>
            <p className="text-[11px] text-rose-600 font-semibold mt-0.5">Immediate extension req.</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <XCircle className="w-5 h-5" />
          </div>
        </button>

        <button
          onClick={() => setStatusFilter(statusFilter === "MissingMandatory" ? "ALL" : "MissingMandatory")}
          className={`text-left bg-white p-4 rounded-2xl border transition-all shadow-sm flex items-center justify-between ${
            statusFilter === "MissingMandatory" ? "border-red-500 ring-2 ring-red-500/20" : "border-slate-200 hover:border-slate-300"
          }`}
        >
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Missing (&gt; ₹50k)</p>
            <h3 className="text-2xl font-black text-red-600 mt-1">{kpis.missing}</h3>
            <p className="text-[11px] text-slate-500 font-semibold mt-0.5">Mandatory GST cargo</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </button>

        <button
          onClick={() => setStatusFilter(statusFilter === "PartBPending" ? "ALL" : "PartBPending")}
          className={`text-left bg-white p-4 rounded-2xl border transition-all shadow-sm flex items-center justify-between col-span-2 lg:col-span-1 ${
            statusFilter === "PartBPending" ? "border-purple-500 ring-2 ring-purple-500/20" : "border-slate-200 hover:border-slate-300"
          }`}
        >
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Part-B Pending</p>
            <h3 className="text-2xl font-black text-purple-700 mt-1">{kpis.partBPending}</h3>
            <p className="text-[11px] text-purple-600 font-semibold mt-0.5">Assign / update truck</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
            <Truck className="w-5 h-5" />
          </div>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200/60 p-3 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="flex items-center px-3 gap-2.5 flex-1 bg-slate-50 rounded-xl border border-slate-200">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Trip #, LR #, E-Way Bill No., Goods Invoice, Customer, Vehicle..."
            className="w-full bg-transparent border-none focus:outline-none text-xs sm:text-sm text-slate-700 font-medium py-2.5 placeholder:text-slate-400"
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery("")} className="text-slate-400 hover:text-slate-600">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              ["ALL", "All Trips"],
              ["MissingMandatory", "Missing >₹50k"],
              ["ExpiringSoon", "Expiring <12h"],
              ["Expired", "Expired"],
              ["PartBPending", "Part-B Pending"],
              ["PendingEntry", "No EWB"],
              ["Active", "Active"],
            ] as [ComplianceFilter, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                statusFilter === key
                  ? "bg-blue-600 text-white shadow-sm"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Compliance Table */}
      <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200/50 overflow-hidden">
        {loading ? (
          <div className="flex justify-center p-16">
            <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          </div>
        ) : (
          <ProtoTable
            headers={[
              "TRIP & LR",
              "CUSTOMER & ROUTE",
              "E-WAY BILL & VALUE",
              "VALIDITY / EXPIRY",
              "PART-B VEHICLE",
              "COMPLIANCE",
              "ACTIONS",
            ]}
            minWidth="1020px"
          >
            {filteredRows.length === 0 ? (
              <tr>
                <Td colSpan={7} className="p-14 text-center text-slate-500">
                  No trips match the selected E-Way Bill filter.
                </Td>
              </tr>
            ) : (
              filteredRows.map((row) => (
                <tr
                  key={row.id}
                  onClick={() => openDrawer(row, "details")}
                  className="hover:bg-slate-50/90 transition-colors cursor-pointer"
                >
                  <Td className="whitespace-nowrap">
                    <div className="font-mono font-bold text-slate-900 text-xs">{row.tripCode}</div>
                    <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                      {row.lrNumber || "LR Pending"}
                    </div>
                  </Td>

                  <Td>
                    <div className="font-bold text-slate-900 text-xs">{row.customerName}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {row.source} → {row.destination}
                    </div>
                  </Td>

                  <Td className="whitespace-nowrap">
                    <div className="font-mono font-bold text-xs text-slate-900">
                      {row.ewayBillNumber || "— Not Entered —"}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                      {row.ewayBillConsignmentValue ? (
                        <span>₹{Number(row.ewayBillConsignmentValue).toLocaleString("en-IN")}</span>
                      ) : (
                        <span>Value not set</span>
                      )}
                      {row.isMandatory && (
                        <span className="px-1.5 py-0.2 rounded bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-bold">
                          &gt;₹50k
                        </span>
                      )}
                    </div>
                  </Td>

                  <Td className="whitespace-nowrap">
                    {row.ewayBillValidUntil ? (
                      <>
                        <div className="text-xs font-semibold text-slate-800">
                          {new Date(row.ewayBillValidUntil).toLocaleString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                        {row.hoursRemaining !== null && (
                          <div
                            className={`text-[11px] font-bold mt-0.5 ${
                              row.hoursRemaining < 0
                                ? "text-rose-600"
                                : row.hoursRemaining <= 12
                                ? "text-amber-600"
                                : "text-emerald-600"
                            }`}
                          >
                            {row.hoursRemaining < 0
                              ? `Expired ${Math.abs(row.hoursRemaining)}h ago`
                              : `${row.hoursRemaining}h remaining`}
                          </div>
                        )}
                      </>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </Td>

                  <Td className="whitespace-nowrap">
                    <div className="font-mono font-bold text-xs text-slate-800">
                      {row.vehicleNumber || "Unassigned"}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Part-B: {row.ewayBillPartBStatus || "Pending"}
                    </div>
                  </Td>

                  <Td className="whitespace-nowrap">{renderComplianceBadge(row)}</Td>

                  <Td className="whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openDrawer(row, "details");
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-600 hover:text-white text-blue-700 border border-blue-200 text-[11px] font-bold transition-colors"
                      >
                        Manage EWB
                      </button>

                      {row.ewayBillNumber && (
                        <>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openDrawer(row, "extend");
                            }}
                            title="Extend E-Way Bill Validity"
                            className="px-2 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-[11px] font-bold"
                          >
                            Extend
                          </button>
                          <a
                            href={`/trips/${row.id}/eway-bill`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            title="Print E-Way Bill & Part-B Slip"
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </a>
                        </>
                      )}

                      {row.ewayBillPdfUrl && (
                        <a
                          href={`${getBackendOrigin()}${row.ewayBillPdfUrl}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title="Open Uploaded Official EWB PDF"
                          className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </Td>
                </tr>
              ))
            )}
          </ProtoTable>
        )}
      </div>

      {/* Slide-over E-Way Bill Compliance Drawer */}
      {selectedRow && (
        <div className="fixed inset-0 z-[100] flex justify-end">
          <div
            className="absolute inset-0 bg-slate-900/30 backdrop-blur-sm"
            onClick={() => setSelectedRow(null)}
          />
          <div className="relative w-full sm:max-w-xl bg-white h-full shadow-2xl flex flex-col border-l border-slate-200">
            <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900">
                    {selectedRow.tripCode} · E-Way Bill Control
                  </h2>
                  {renderComplianceBadge(selectedRow)}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedRow.customerName} · {selectedRow.source} → {selectedRow.destination}
                </p>
              </div>
              <button
                onClick={() => setSelectedRow(null)}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tabs */}
            <div className="px-6 pt-3 border-b border-slate-100 flex items-center justify-between bg-white">
              <div className="flex gap-2">
                <button
                  onClick={() => setDrawerTab("details")}
                  className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors ${
                    drawerTab === "details"
                      ? "border-blue-600 text-blue-600"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Part A &amp; Part B Details
                </button>
                <button
                  onClick={() => setDrawerTab("extend")}
                  disabled={!selectedRow.ewayBillNumber}
                  className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors disabled:opacity-40 ${
                    drawerTab === "extend"
                      ? "border-amber-600 text-amber-700"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Extend Validity
                </button>
              </div>
              {selectedRow.ewayBillNumber && (
                <a
                  href={`/trips/${selectedRow.id}/eway-bill`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-bold text-blue-600 hover:underline flex items-center gap-1 pb-2"
                >
                  <Printer className="w-3.5 h-3.5" /> Print EWB Slip
                </a>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {drawerTab === "details" ? (
                <form id="ewbForm" onSubmit={handleSaveEwayBill} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                        12-Digit E-Way Bill No.
                      </label>
                      <input
                        maxLength={12}
                        value={form.ewayBillNumber}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            ewayBillNumber: e.target.value.replace(/\D/g, ""),
                          })
                        }
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-slate-900 bg-slate-50 focus:bg-white outline-none focus:border-blue-500"
                        placeholder="e.g. 181000249512"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Cargo / Invoice Value (₹)
                      </label>
                      <input
                        type="number"
                        value={form.ewayBillConsignmentValue}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            ewayBillConsignmentValue: e.target.value,
                          })
                        }
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 bg-slate-50 focus:bg-white outline-none focus:border-blue-500"
                        placeholder="e.g. 250000"
                      />
                      {Number(form.ewayBillConsignmentValue || 0) > 50000 && (
                        <span className="text-[10px] font-bold text-amber-700 mt-1 block">
                          Consignment &gt; ₹50,000 — E-Way Bill mandatory by GST law
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Goods Invoice / Challan No.
                      </label>
                      <input
                        value={form.ewayBillDocumentNo}
                        onChange={(e) =>
                          setForm({ ...form, ewayBillDocumentNo: e.target.value })
                        }
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-900 bg-slate-50 focus:bg-white outline-none focus:border-blue-500"
                        placeholder="e.g. INV-99421"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Approx Distance (KM)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          value={form.ewayBillDistanceKm}
                          onChange={(e) =>
                            setForm({ ...form, ewayBillDistanceKm: e.target.value })
                          }
                          className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-900 bg-slate-50 focus:bg-white outline-none focus:border-blue-500"
                          placeholder="e.g. 380"
                        />
                        <button
                          type="button"
                          onClick={handleAutoCalcValidity}
                          title="Calculate GST validity using 200 km/day rule"
                          className="px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold flex items-center gap-1 shrink-0"
                        >
                          <Calculator className="w-3.5 h-3.5" /> Auto
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Generated Date &amp; Time
                      </label>
                      <input
                        type="datetime-local"
                        value={form.ewayBillGeneratedAt}
                        onChange={(e) =>
                          setForm({ ...form, ewayBillGeneratedAt: e.target.value })
                        }
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 bg-slate-50 focus:bg-white outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Valid Until (Expiry)
                      </label>
                      <input
                        type="datetime-local"
                        value={form.ewayBillValidUntil}
                        onChange={(e) =>
                          setForm({ ...form, ewayBillValidUntil: e.target.value })
                        }
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 bg-slate-50 focus:bg-white outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      Customer Goods E-Invoice IRN (Optional Reference)
                    </label>
                    <input
                      value={form.ewayBillIrn}
                      onChange={(e) =>
                        setForm({ ...form, ewayBillIrn: e.target.value })
                      }
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-mono text-slate-800 bg-slate-50 focus:bg-white outline-none focus:border-blue-500"
                      placeholder="64-character IRP IRN hash if generated from E-Invoice"
                    />
                  </div>

                  {/* Part-B Section */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Truck className="w-4 h-4 text-blue-600" />
                      Part-B Transporter &amp; Vehicle Update
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10.5px] font-bold text-slate-500 uppercase mb-1">
                          Vehicle Number
                        </label>
                        <input
                          value={form.vehicleNumber}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              vehicleNumber: e.target.value.toUpperCase(),
                            })
                          }
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-bold bg-white"
                          placeholder="e.g. KA01R1235"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-bold text-slate-500 uppercase mb-1">
                          Part-B Status
                        </label>
                        <select
                          value={form.ewayBillPartBStatus}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              ewayBillPartBStatus: e.target.value,
                            })
                          }
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white"
                        >
                          <option value="Updated">Updated on Portal</option>
                          <option value="Pending">Part-A Only (Part-B Pending)</option>
                          <option value="NotRequired">Not Required (&lt; ₹50k)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-bold text-slate-500 uppercase mb-1">
                          Place of Update
                        </label>
                        <input
                          value={form.place}
                          onChange={(e) =>
                            setForm({ ...form, place: e.target.value })
                          }
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white"
                          placeholder="City / Hub"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-bold text-slate-500 uppercase mb-1">
                          Update Reason
                        </label>
                        <input
                          value={form.reason}
                          onChange={(e) =>
                            setForm({ ...form, reason: e.target.value })
                          }
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white"
                          placeholder="Dispatch / Transshipment / Breakdown"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Upload E-Way Bill PDF */}
                  <div className="p-4 rounded-2xl border border-dashed border-slate-300 bg-white space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-emerald-600" />
                        Official E-Way Bill PDF / Copy (Shown to Driver)
                      </span>
                      {form.ewayBillPdfUrl && (
                        <a
                          href={`${getBackendOrigin()}${form.ewayBillPdfUrl}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-bold text-blue-600 hover:underline flex items-center gap-1"
                        >
                          View Uploaded File <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    <label className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer transition-colors">
                      {uploadingPdf ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Upload className="w-4 h-4" />
                      )}
                      <span>{uploadingPdf ? "Uploading..." : "Upload EWB PDF or Photo"}</span>
                      <input
                        type="file"
                        accept=".pdf,image/*"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </form>
              ) : (
                <form id="extendForm" onSubmit={handleExtendValidity} className="space-y-4">
                  <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <CalendarClock className="w-4 h-4 text-amber-700" />
                      Extend E-Way Bill Validity (#{selectedRow.ewayBillNumber})
                    </div>
                    <p>
                      Under GST rules, validity can be extended up to 8 hours before or after expiry during genuine transit delays, breakdowns, or natural calamities.
                    </p>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      New Extended Valid Until *
                    </label>
                    <input
                      required
                      type="datetime-local"
                      value={extendForm.validUntil}
                      onChange={(e) =>
                        setExtendForm({ ...extendForm, validUntil: e.target.value })
                      }
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Extension Reason
                      </label>
                      <select
                        value={extendForm.reason}
                        onChange={(e) =>
                          setExtendForm({ ...extendForm, reason: e.target.value })
                        }
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900"
                      >
                        <option value="Traffic / Highway Congestion">Traffic / Highway Congestion</option>
                        <option value="Vehicle Breakdown">Vehicle Breakdown</option>
                        <option value="Transshipment at Hub">Transshipment at Hub</option>
                        <option value="Natural Calamity">Natural Calamity</option>
                        <option value="Law & Order / Checkpost">Law &amp; Order / Checkpost</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Current Location / Place
                      </label>
                      <input
                        value={extendForm.place}
                        onChange={(e) =>
                          setExtendForm({ ...extendForm, place: e.target.value })
                        }
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium"
                        placeholder="e.g. Hosur Checkpost"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Remaining Distance (KM)
                      </label>
                      <input
                        type="number"
                        value={extendForm.remainingDistanceKm}
                        onChange={(e) =>
                          setExtendForm({
                            ...extendForm,
                            remainingDistanceKm: e.target.value,
                          })
                        }
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium"
                        placeholder="e.g. 140"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Vehicle Number (if swapped)
                      </label>
                      <input
                        value={extendForm.vehicleNumber}
                        onChange={(e) =>
                          setExtendForm({
                            ...extendForm,
                            vehicleNumber: e.target.value.toUpperCase(),
                          })
                        }
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold"
                        placeholder="Vehicle No."
                      />
                    </div>
                  </div>
                </form>
              )}

              {/* Part-B & Validity Audit History */}
              {parsedHistory.length > 0 && (
                <div className="pt-4 border-t border-slate-200 space-y-2.5">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-slate-500" />
                    Part-B &amp; Compliance Audit Log
                  </h4>
                  <div className="space-y-2">
                    {parsedHistory.map((h: any, idx: number) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs flex items-start justify-between gap-3"
                      >
                        <div>
                          <div className="font-bold text-slate-900">
                            {h.action} · <span className="font-mono text-blue-700">{h.vehicleNumber}</span>
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            {h.reason} {h.place ? `(${h.place})` : ""}
                          </div>
                        </div>
                        <span className="text-[10.5px] text-slate-400 whitespace-nowrap">
                          {h.updatedAt ? new Date(h.updatedAt).toLocaleString("en-IN") : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="p-5 border-t border-slate-100 bg-white flex gap-3">
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                className="px-4 py-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                form={drawerTab === "details" ? "ewbForm" : "extendForm"}
                disabled={saving}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl text-xs shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                {drawerTab === "details" ? "Save E-Way Bill & Part-B" : "Confirm Validity Extension"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function EwayBillsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[300px] flex items-center justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        </div>
      }
    >
      <EwayBillsContent />
    </Suspense>
  );
}
