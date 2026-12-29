"use client";

import { useEffect, useMemo, useState } from "react";
import {
  getVehicles,
  getDrivers,
  getVendors,
  reportTripBreakdownTransfer,
} from "@/lib/api";
import {
  AlertTriangle,
  Truck,
  X,
  Loader2,
  ShieldCheck,
  Wrench,
  ArrowRight,
  GitBranch,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

interface BreakdownTransferModalProps {
  trip: any | null;
  onClose: () => void;
  onSuccess: (result?: any) => void;
}

export function BreakdownTransferModal({
  trip,
  onClose,
  onSuccess,
}: BreakdownTransferModalProps) {
  const [vendors, setVendors] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [loadingMaster, setLoadingMaster] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [mode, setMode] = useState<"SwapSameTrip" | "CreateRescueLeg">("SwapSameTrip");
  const [fleetMode, setFleetMode] = useState<"OWN" | "VENDOR">("OWN");

  const [form, setForm] = useState({
    breakdownLocation: "",
    breakdownReason: "Engine / Mechanical Failure",
    breakdownOdometerKm: "",
    markOldVehicleMaintenance: true,
    rescueVendorId: "",
    rescueVehicleId: "",
    rescueDriverId: "",
    rescueFreightCharges: "",
    rescueAdvanceAmount: "",
    originalVendorProRataFreight: "",
    transshipmentCharges: "",
    extendEwbValidUntil: "",
  });

  useEffect(() => {
    if (!trip) return;
    setLoadingMaster(true);
    setMode(trip.vendorId ? "CreateRescueLeg" : "SwapSameTrip");
    setFleetMode("OWN");
    setForm({
      breakdownLocation: "",
      breakdownReason: "Engine / Mechanical Failure",
      breakdownOdometerKm: "",
      markOldVehicleMaintenance: true,
      rescueVendorId: "",
      rescueVehicleId: "",
      rescueDriverId: "",
      rescueFreightCharges: "",
      rescueAdvanceAmount: "",
      originalVendorProRataFreight: trip.freightCharges
        ? String(Math.round(Number(trip.freightCharges) * 0.5))
        : "",
      transshipmentCharges: "",
      extendEwbValidUntil: trip.ewayBillValidUntil
        ? new Date(trip.ewayBillValidUntil).toISOString().slice(0, 16)
        : "",
    });

    Promise.all([getVendors(), getVehicles(), getDrivers()])
      .then(([v, veh, drv]) => {
        setVendors(Array.isArray(v) ? v : []);
        setVehicles(Array.isArray(veh) ? veh : []);
        setDrivers(Array.isArray(drv) ? drv : []);
      })
      .catch(console.error)
      .finally(() => setLoadingMaster(false));
  }, [trip]);

  const availableVehicles = useMemo(() => {
    if (!trip) return [];
    return vehicles.filter((v) => {
      if (v.id === trip.vehicleId) return false;
      if (v.status === "Maintenance" || v.status === "Inactive") return false;
      if (fleetMode === "OWN") return !v.vendorId;
      if (form.rescueVendorId) return String(v.vendorId) === form.rescueVendorId;
      return !!v.vendorId;
    });
  }, [vehicles, trip, fleetMode, form.rescueVendorId]);

  const availableDrivers = useMemo(() => {
    if (!trip) return [];
    return drivers.filter((d) => {
      if (fleetMode === "OWN") return !d.vendorId;
      if (form.rescueVendorId) return String(d.vendorId) === form.rescueVendorId;
      return !!d.vendorId;
    });
  }, [drivers, trip, fleetMode, form.rescueVendorId]);

  const handleVehicleSelect = (vId: string) => {
    const veh = vehicles.find((v) => String(v.id) === vId);
    let matchedDriverId = form.rescueDriverId;
    if (veh) {
      const match = drivers.find(
        (d) =>
          (d.vehicleId && String(d.vehicleId) === vId) ||
          (veh.ownerName &&
            d.name?.toLowerCase().includes(veh.ownerName.toLowerCase()))
      );
      if (match) matchedDriverId = String(match.id);
    }
    setForm((prev) => ({
      ...prev,
      rescueVehicleId: vId,
      rescueDriverId: matchedDriverId,
    }));
  };

  if (!trip) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.breakdownLocation.trim() || !form.breakdownReason.trim()) {
      toast.error("Please enter the breakdown location and reason.");
      return;
    }
    if (!form.rescueVehicleId || !form.rescueDriverId) {
      toast.error("Please select both a rescue truck and rescue driver.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await reportTripBreakdownTransfer(trip.id, {
        mode,
        breakdownLocation: form.breakdownLocation.trim(),
        breakdownReason: form.breakdownReason.trim(),
        breakdownOdometerKm: form.breakdownOdometerKm
          ? Number(form.breakdownOdometerKm)
          : undefined,
        markOldVehicleMaintenance: form.markOldVehicleMaintenance,
        rescueVendorId:
          fleetMode === "VENDOR" && form.rescueVendorId
            ? Number(form.rescueVendorId)
            : null,
        rescueVehicleId: Number(form.rescueVehicleId),
        rescueDriverId: Number(form.rescueDriverId),
        rescueFreightCharges: form.rescueFreightCharges
          ? Number(form.rescueFreightCharges)
          : undefined,
        rescueAdvanceAmount: form.rescueAdvanceAmount
          ? Number(form.rescueAdvanceAmount)
          : undefined,
        originalVendorProRataFreight:
          mode === "CreateRescueLeg" && form.originalVendorProRataFreight !== ""
            ? Number(form.originalVendorProRataFreight)
            : undefined,
        transshipmentCharges: form.transshipmentCharges
          ? Number(form.transshipmentCharges)
          : undefined,
        extendEwbValidUntil: form.extendEwbValidUntil
          ? new Date(form.extendEwbValidUntil).toISOString()
          : undefined,
      });

      toast.success(res?.message || "Cargo transferred to rescue truck successfully!");
      onSuccess(res);
    } catch (err: any) {
      toast.error(err?.message || "Failed to process breakdown rescue transfer");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex justify-end">
      <div
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative w-full sm:max-w-xl bg-white h-full shadow-2xl flex flex-col border-l border-slate-200">
        {/* Header */}
        <div className="px-6 py-4 border-b border-rose-100 bg-rose-50/70 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-rose-600" />
              <h3 className="font-bold text-base sm:text-lg text-slate-900">
                Breakdown &amp; Rescue Truck Transfer
              </h3>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              TRP-{1000 + trip.id} · Current Truck:{" "}
              <strong className="font-mono">{trip.vehicle?.vehicleNumber || "N/A"}</strong> ·{" "}
              {trip.indent?.source} → {trip.indent?.destination}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-rose-100 rounded-xl"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {loadingMaster ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
            </div>
          ) : (
            <form id="breakdownForm" onSubmit={handleSubmit} className="space-y-5">
              {/* Transfer Mode Selector */}
              <div className="space-y-2">
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  1. Transshipment Accounting Mode
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMode("SwapSameTrip")}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      mode === "SwapSameTrip"
                        ? "border-blue-600 bg-blue-50/60 ring-2 ring-blue-500/20"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <RefreshCw className="w-3.5 h-3.5 text-blue-600" />
                      Swap Truck on Same Trip
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                      Keeps TRP-{1000 + trip.id}, LR &amp; single settlement; swaps truck, driver, GPS &amp; E-Way Bill Part-B.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMode("CreateRescueLeg")}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      mode === "CreateRescueLeg"
                        ? "border-amber-600 bg-amber-50/60 ring-2 ring-amber-500/20"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <GitBranch className="w-3.5 h-3.5 text-amber-600" />
                      Split Linked Rescue Leg
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                      Closes Leg 1 for Vendor 1 pro-rata payout &amp; creates a Rescue Leg for the new rescue truck.
                    </p>
                  </button>
                </div>
              </div>

              {/* Breakdown Event Details */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Wrench className="w-4 h-4 text-rose-600" />
                  2. Breakdown Incident Details
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10.5px] font-bold text-slate-500 uppercase mb-1">
                      Breakdown Location / Highway *
                    </label>
                    <input
                      required
                      value={form.breakdownLocation}
                      onChange={(e) =>
                        setForm({ ...form, breakdownLocation: e.target.value })
                      }
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white"
                      placeholder="e.g. Tumkur NH-48 Toll Plaza"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-bold text-slate-500 uppercase mb-1">
                      Breakdown Reason *
                    </label>
                    <select
                      value={form.breakdownReason}
                      onChange={(e) =>
                        setForm({ ...form, breakdownReason: e.target.value })
                      }
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white"
                    >
                      <option value="Engine / Mechanical Failure">Engine / Mechanical Failure</option>
                      <option value="Tyre Burst / Axle Issue">Tyre Burst / Axle Issue</option>
                      <option value="Clutch / Gearbox Failure">Clutch / Gearbox Failure</option>
                      <option value="Road Accident / Collision">Road Accident / Collision</option>
                      <option value="Electrical / Alternator Issue">Electrical / Alternator Issue</option>
                      <option value="Permit / RTO Detention">Permit / RTO Detention</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10.5px] font-bold text-slate-500 uppercase mb-1">
                      Breakdown Odometer (KM)
                    </label>
                    <input
                      type="number"
                      value={form.breakdownOdometerKm}
                      onChange={(e) =>
                        setForm({ ...form, breakdownOdometerKm: e.target.value })
                      }
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white"
                      placeholder="Optional KM"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-bold text-slate-500 uppercase mb-1">
                      Shifting / Crane Cost (₹)
                    </label>
                    <input
                      type="number"
                      value={form.transshipmentCharges}
                      onChange={(e) =>
                        setForm({ ...form, transshipmentCharges: e.target.value })
                      }
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white"
                      placeholder="Labour / crane ₹"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={form.markOldVehicleMaintenance}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        markOldVehicleMaintenance: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded text-rose-600 border-slate-300"
                  />
                  <span>
                    Mark broken-down vehicle ({trip.vehicle?.vehicleNumber || "Old Truck"}) as{" "}
                    <strong>Maintenance</strong>
                  </span>
                </label>
              </div>

              {/* Rescue Fleet Assignment */}
              <div className="p-4 rounded-2xl bg-blue-50/40 border border-blue-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-blue-600" />
                    3. Rescue Vehicle &amp; Driver
                  </div>
                  <div className="flex bg-white border border-slate-200 p-0.5 rounded-lg text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() =>
                        {
                          setFleetMode("OWN");
                          setForm((p) => ({
                            ...p,
                            rescueVendorId: "",
                            rescueVehicleId: "",
                            rescueDriverId: "",
                          }));
                        }
                      }
                      className={`px-2.5 py-1 rounded-md ${
                        fleetMode === "OWN"
                          ? "bg-blue-600 text-white"
                          : "text-slate-600"
                      }`}
                    >
                      Own Fleet
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        {
                          setFleetMode("VENDOR");
                          setForm((p) => ({
                            ...p,
                            rescueVehicleId: "",
                            rescueDriverId: "",
                          }));
                        }
                      }
                      className={`px-2.5 py-1 rounded-md ${
                        fleetMode === "VENDOR"
                          ? "bg-blue-600 text-white"
                          : "text-slate-600"
                      }`}
                    >
                      Market Vendor
                    </button>
                  </div>
                </div>

                {fleetMode === "VENDOR" && (
                  <div>
                    <label className="block text-[10.5px] font-bold text-slate-500 uppercase mb-1">
                      Rescue Vendor
                    </label>
                    <select
                      value={form.rescueVendorId}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          rescueVendorId: e.target.value,
                          rescueVehicleId: "",
                          rescueDriverId: "",
                        })
                      }
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white"
                    >
                      <option value="">All Market Vendors</option>
                      {vendors.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.code || `VEND-${v.id}`})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10.5px] font-bold text-slate-500 uppercase mb-1">
                      Rescue Truck *
                    </label>
                    <select
                      required
                      value={form.rescueVehicleId}
                      onChange={(e) => handleVehicleSelect(e.target.value)}
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-bold bg-white"
                    >
                      <option value="">Select rescue vehicle...</option>
                      {availableVehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.vehicleNumber} ({v.type || `${v.capacity}T`})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-bold text-slate-500 uppercase mb-1">
                      Rescue Driver *
                    </label>
                    <select
                      required
                      value={form.rescueDriverId}
                      onChange={(e) =>
                        setForm({ ...form, rescueDriverId: e.target.value })
                      }
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white"
                    >
                      <option value="">Select rescue driver...</option>
                      {availableDrivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} {d.phone ? `(${d.phone})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {mode === "CreateRescueLeg" && (
                  <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-blue-200/70">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-1">
                        Leg 1 Pro-Rata (₹)
                      </label>
                      <input
                        type="number"
                        value={form.originalVendorProRataFreight}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            originalVendorProRataFreight: e.target.value,
                          })
                        }
                        className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold bg-white"
                        placeholder="Vendor 1 ₹"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-1">
                        Rescue Freight (₹)
                      </label>
                      <input
                        type="number"
                        value={form.rescueFreightCharges}
                        onChange={(e) =>
                          setForm({ ...form, rescueFreightCharges: e.target.value })
                        }
                        className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold bg-white"
                        placeholder="Rescue ₹"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-1">
                        Rescue Advance (₹)
                      </label>
                      <input
                        type="number"
                        value={form.rescueAdvanceAmount}
                        onChange={(e) =>
                          setForm({ ...form, rescueAdvanceAmount: e.target.value })
                        }
                        className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold bg-white"
                        placeholder="Advance ₹"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* E-Way Bill Auto Part-B Banner */}
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    E-Way Bill Part-B &amp; GPS Auto-Sync
                  </span>
                  {trip.ewayBillNumber && (
                    <span className="font-mono font-bold text-[11px] bg-white px-2 py-0.5 rounded border border-emerald-200">
                      EWB: {trip.ewayBillNumber}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-emerald-800 leading-snug">
                  Part-B will automatically update to the rescue truck, GPS radar will rebind, and WhatsApp alerts will notify both Rescue Driver and Customer.
                </p>
                {trip.ewayBillNumber && (
                  <div className="pt-1">
                    <label className="block text-[10px] font-bold text-emerald-800 uppercase mb-1">
                      Extend E-Way Bill Valid Until (Optional)
                    </label>
                    <input
                      type="datetime-local"
                      value={form.extendEwbValidUntil}
                      onChange={(e) =>
                        setForm({ ...form, extendEwbValidUntil: e.target.value })
                      }
                      className="w-full border border-emerald-300 rounded-lg px-2.5 py-1.5 text-xs bg-white font-semibold"
                    />
                  </div>
                )}
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="p-5 border-t border-slate-100 bg-white flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="breakdownForm"
            disabled={submitting || loadingMaster}
            className="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-bold py-3 rounded-xl text-xs shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ArrowRight className="w-4 h-4" />
            )}
            Transfer Goods &amp; Dispatch Rescue Truck
          </button>
        </div>
      </div>
    </div>
  );
}
