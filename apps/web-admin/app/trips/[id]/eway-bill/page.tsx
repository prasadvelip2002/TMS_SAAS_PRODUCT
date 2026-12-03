"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { fetchApi } from "@/lib/api";
import { Printer, ArrowLeft, ShieldCheck } from "lucide-react";

export default function EwayBillSlipPrint() {
  const params = useParams();
  const router = useRouter();
  const tripId = params.id as string;
  const [trip, setTrip] = useState<any>(null);
  const [company, setCompany] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!tripId) return;
    Promise.all([
      fetchApi(`/Trips/${tripId}`),
      fetchApi("/Companies/current").catch(() => null),
    ])
      .then(([tripData, companyData]) => {
        setTrip(tripData);
        setCompany(companyData);
        setLoading(false);
      })
      .catch((err) => {
        console.error("Failed to load trip for EWB slip:", err);
        setLoading(false);
      });
  }, [tripId]);

  if (loading) return <div className="p-10 text-center font-sans">Loading E-Way Bill Slip...</div>;
  if (!trip) return <div className="p-10 text-center font-sans text-red-600 font-bold">Trip not found.</div>;

  const companyName = company?.name || "LogiPulse Logistics Solutions";
  const lrNumber = trip.lrNumber || `LOGIPULSE-LR-${String(trip.id).padStart(4, "0")}`;
  let history: any[] = [];
  if (trip.ewayBillVehicleHistoryJson) {
    try {
      const parsed = JSON.parse(trip.ewayBillVehicleHistoryJson);
      if (Array.isArray(parsed)) history = parsed;
    } catch {
      history = [];
    }
  }

  const isExpired =
    trip.ewayBillValidUntil &&
    new Date(trip.ewayBillValidUntil).getTime() < Date.now() &&
    !["Completed", "Closed", "Delivered"].includes(trip.status);

  return (
    <div className="bg-slate-100 print:bg-white min-h-screen text-slate-900 font-sans py-6 print:py-0">
      <div className="max-w-[210mm] mx-auto mb-4 px-4 sm:px-0 flex items-center justify-between print:hidden">
        <button
          onClick={() => router.back()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold shadow-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm"
        >
          <Printer className="w-4 h-4" />
          Print / Save PDF
        </button>
      </div>

      <div className="w-full max-w-[210mm] mx-auto bg-white shadow-lg print:shadow-none p-[18mm] print:p-[10mm] space-y-6">
        {/* Top Header */}
        <div className="flex justify-between items-start border-b-2 border-slate-900 pb-4">
          <div>
            <img src="/logo.png" alt={companyName} className="h-10 mb-2 object-contain" />
            <h1 className="text-lg font-black uppercase tracking-wider text-slate-900">{companyName}</h1>
            <p className="text-[11px] text-slate-600">
              {[company?.address, company?.city, company?.state].filter(Boolean).join(", ") || "Transporter Compliance Desk"}
            </p>
            {company?.gstin && (
              <p className="text-[11px] font-mono text-slate-700 mt-0.5">Transporter GSTIN / ID: {company.gstin}</p>
            )}
          </div>
          <div className="text-right">
            <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-blue-700 mb-1">
              <ShieldCheck className="w-4 h-4" />
              GST E-Way Bill &amp; Part-B Slip
            </div>
            <div className="border-2 border-slate-900 px-3 py-2 text-left space-y-0.5 bg-slate-50">
              <div className="text-xs">
                <strong>EWB No:</strong>{" "}
                <span className="font-mono font-black text-sm">{trip.ewayBillNumber || "NOT GENERATED"}</span>
              </div>
              <div className="text-xs">
                <strong>Trip / LR:</strong> TRP-{1000 + trip.id} / {lrNumber}
              </div>
              <div className="text-xs">
                <strong>Generated:</strong>{" "}
                {trip.ewayBillGeneratedAt ? new Date(trip.ewayBillGeneratedAt).toLocaleString("en-IN") : "—"}
              </div>
              <div className="text-xs">
                <strong>Valid Until:</strong>{" "}
                <span className={isExpired ? "text-red-600 font-bold" : "font-bold"}>
                  {trip.ewayBillValidUntil ? new Date(trip.ewayBillValidUntil).toLocaleString("en-IN") : "—"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Part A: Consignment & Invoice Details */}
        <div>
          <h2 className="text-xs font-black uppercase tracking-wider text-slate-500 mb-2">
            Part A · Goods &amp; Consignment Particulars
          </h2>
          <table className="w-full text-xs border-collapse border border-slate-400">
            <tbody>
              <tr className="border-b border-slate-300">
                <th className="p-2.5 bg-slate-50 text-left w-1/4 border-r border-slate-300">Consignor / Customer</th>
                <td className="p-2.5 w-1/4 border-r border-slate-300 font-bold">{trip.indent?.customer?.name || "—"}</td>
                <th className="p-2.5 bg-slate-50 text-left w-1/4 border-r border-slate-300">Customer GSTIN</th>
                <td className="p-2.5 font-mono">{trip.indent?.customer?.gstin || "Unregistered"}</td>
              </tr>
              <tr className="border-b border-slate-300">
                <th className="p-2.5 bg-slate-50 text-left border-r border-slate-300">Origin (From)</th>
                <td className="p-2.5 border-r border-slate-300 font-semibold">{trip.indent?.source || "—"}</td>
                <th className="p-2.5 bg-slate-50 text-left border-r border-slate-300">Destination (To)</th>
                <td className="p-2.5 font-semibold">{trip.indent?.destination || "—"}</td>
              </tr>
              <tr className="border-b border-slate-300">
                <th className="p-2.5 bg-slate-50 text-left border-r border-slate-300">Goods Invoice / Doc No.</th>
                <td className="p-2.5 border-r border-slate-300 font-mono">{trip.ewayBillDocumentNo || "—"}</td>
                <th className="p-2.5 bg-slate-50 text-left border-r border-slate-300">Consignment Value</th>
                <td className="p-2.5 font-bold">
                  {trip.ewayBillConsignmentValue ? `₹${Number(trip.ewayBillConsignmentValue).toLocaleString("en-IN")}` : "—"}
                </td>
              </tr>
              <tr>
                <th className="p-2.5 bg-slate-50 text-left border-r border-slate-300">Cargo &amp; Weight</th>
                <td className="p-2.5 border-r border-slate-300">
                  {trip.indent?.material || "Freight"} ({trip.indent?.weight || 0} T)
                </td>
                <th className="p-2.5 bg-slate-50 text-left border-r border-slate-300">Approx Distance</th>
                <td className="p-2.5">{trip.ewayBillDistanceKm ? `${trip.ewayBillDistanceKm} km` : "—"}</td>
              </tr>
              {trip.ewayBillIrn && (
                <tr className="border-t border-slate-300">
                  <th className="p-2.5 bg-slate-50 text-left border-r border-slate-300">Goods E-Invoice IRN</th>
                  <td colSpan={3} className="p-2.5 font-mono text-[11px] break-all">
                    {trip.ewayBillIrn}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Part B: Vehicle & Transporter Details */}
        <div>
          <h2 className="text-xs font-black uppercase tracking-wider text-slate-500 mb-2">
            Part B · Vehicle &amp; Transporter Particulars
          </h2>
          <table className="w-full text-xs border-collapse border border-slate-400">
            <tbody>
              <tr className="border-b border-slate-300">
                <th className="p-2.5 bg-slate-50 text-left w-1/4 border-r border-slate-300">Mode &amp; Vehicle No.</th>
                <td className="p-2.5 w-1/4 border-r border-slate-300 font-mono font-black text-sm">
                  Road · {trip.vehicle?.vehicleNumber || "Unassigned"}
                </td>
                <th className="p-2.5 bg-slate-50 text-left w-1/4 border-r border-slate-300">Part-B Portal Status</th>
                <td className="p-2.5 font-bold">{trip.ewayBillPartBStatus || "Pending"}</td>
              </tr>
              <tr>
                <th className="p-2.5 bg-slate-50 text-left border-r border-slate-300">Driver Name &amp; Mobile</th>
                <td className="p-2.5 border-r border-slate-300">
                  {trip.driver?.name || "—"} {trip.driver?.phone ? `(${trip.driver.phone})` : ""}
                </td>
                <th className="p-2.5 bg-slate-50 text-left border-r border-slate-300">Last Part-B Update</th>
                <td className="p-2.5">
                  {trip.ewayBillPartBUpdatedAt ? new Date(trip.ewayBillPartBUpdatedAt).toLocaleString("en-IN") : "—"}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Audit History */}
        {history.length > 0 && (
          <div>
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-500 mb-2">
              Part-B Vehicle &amp; Extension Log
            </h2>
            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300">
                  <th className="p-2 text-left border-r border-slate-300">Action</th>
                  <th className="p-2 text-left border-r border-slate-300">Vehicle No.</th>
                  <th className="p-2 text-left border-r border-slate-300">Place</th>
                  <th className="p-2 text-left border-r border-slate-300">Reason</th>
                  <th className="p-2 text-left">Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h: any, i: number) => (
                  <tr key={i} className="border-b border-slate-200">
                    <td className="p-2 border-r border-slate-200 font-semibold">{h.action}</td>
                    <td className="p-2 border-r border-slate-200 font-mono">{h.vehicleNumber}</td>
                    <td className="p-2 border-r border-slate-200">{h.place || "—"}</td>
                    <td className="p-2 border-r border-slate-200">{h.reason || "—"}</td>
                    <td className="p-2">{h.updatedAt ? new Date(h.updatedAt).toLocaleString("en-IN") : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="pt-8 border-t border-slate-300 flex justify-between items-end text-[11px] text-slate-500">
          <div>Generated via LogiPulse TMS · Keep inside driver cabin during transit</div>
          <div className="text-right font-bold text-slate-800">Authorized Dispatch Signatory</div>
        </div>
      </div>
    </div>
  );
}
