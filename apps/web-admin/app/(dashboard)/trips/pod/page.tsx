"use client";

import { useEffect, useState, useRef, useMemo } from "react";
import { fetchApi, getApiBaseUrl, getBackendOrigin, sendWhatsAppMessage } from "@/lib/api";
import { ProtoTable, Td, Badge } from "@/components/PrototypeUI";
import { 
  Loader2, Camera, CheckCircle, Smartphone, ExternalLink, XCircle, X, 
  Search, Grid, List, Image as ImageIcon, FileText, MessageCircle, 
  Receipt, ArrowRight, AlertTriangle, Clock, RefreshCw, UploadCloud, CheckCircle2
} from "lucide-react";
import Link from "next/link";

type PodStatusFilter = "ALL" | "PENDING_REVIEW" | "AWAITING_UPLOAD" | "VERIFIED";

export default function AdminPODDashboard() {
  const [trips, setTrips] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<PodStatusFilter>("ALL");
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');

  // Verify Slide-Over Panel
  const [isVerifyPanelOpen, setIsVerifyPanelOpen] = useState(false);
  const [selectedTrip, setSelectedTrip] = useState<any>(null);
  const [tripDocuments, setTripDocuments] = useState<any[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [approving, setApproving] = useState(false);

  // Admin Native Upload State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingTrip, setUploadingTrip] = useState<any>(null);
  const [isUploading, setIsUploading] = useState(false);

  // Driver WhatsApp modal state
  const [whatsAppModalTrip, setWhatsAppModalTrip] = useState<any>(null);
  const [customPhone, setCustomPhone] = useState("");
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await fetchApi("/Trips");
      // Filter trips that are Assigned, Started, Delivered, or Closed (Waiting for or completed POD review)
      const podTrips = (Array.isArray(data) ? data : []).filter((t: any) => 
        (t.status === "Assigned" || t.status === "Started" || t.status === "Delivered" || t.status === "Closed")
      );
      setTrips(podTrips);
    } catch (error) {
      console.error("Failed to load trips for POD:", error);
    } finally {
      setLoading(false);
    }
  };

  // Status Counts
  const counts = useMemo(() => {
    let pending = 0;
    let awaiting = 0;
    let verified = 0;
    trips.forEach((t) => {
      if (t.podReceivedDate) {
        verified++;
      } else if (t.podUploadedDate) {
        pending++;
      } else {
        awaiting++;
      }
    });
    return {
      all: trips.length,
      pending,
      awaiting,
      verified,
    };
  }, [trips]);

  // Filtered trips
  const filteredTrips = useMemo(() => {
    return trips.filter((trip) => {
      // Status filter
      if (statusFilter === "PENDING_REVIEW" && !(trip.podUploadedDate && !trip.podReceivedDate)) {
        return false;
      }
      if (statusFilter === "AWAITING_UPLOAD" && (trip.podUploadedDate || trip.podReceivedDate)) {
        return false;
      }
      if (statusFilter === "VERIFIED" && !trip.podReceivedDate) {
        return false;
      }

      // Search query
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        `trp-${1000 + trip.id}`.toLowerCase().includes(q) ||
        `trp-${trip.id}`.toLowerCase().includes(q) ||
        trip.id?.toString().includes(q) ||
        trip.indent?.customer?.name?.toLowerCase().includes(q) ||
        trip.indent?.source?.toLowerCase().includes(q) ||
        trip.indent?.destination?.toLowerCase().includes(q) ||
        trip.indent?.warehouseLocation?.toLowerCase().includes(q) ||
        trip.driver?.name?.toLowerCase().includes(q) ||
        trip.driver?.phone?.toLowerCase().includes(q) ||
        trip.vehicle?.vehicleNumber?.toLowerCase().includes(q) ||
        trip.vehicle?.rcNumber?.toLowerCase().includes(q) ||
        trip.status?.toLowerCase().includes(q)
      );
    });
  }, [trips, statusFilter, searchQuery]);

  const openVerifyPanel = async (trip: any) => {
    setSelectedTrip(trip);
    setIsVerifyPanelOpen(true);
    setLoadingDocs(true);
    try {
      const data = await fetchApi(`/Documents/trip/${trip.id}`);
      setTripDocuments(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error("Failed to load documents for trip:", e);
      setTripDocuments([]);
    } finally {
      setLoadingDocs(false);
    }
  };

  const handleApprove = async (tripId: number) => {
    setApproving(true);
    try {
      await fetchApi(`/Documents/pod/approve/${tripId}`, { method: "POST" });
      // Update local state directly
      setTrips(prev => prev.map(t => t.id === tripId ? { ...t, podReceivedDate: new Date().toISOString(), status: "Closed" } : t));
      if (selectedTrip?.id === tripId) {
        setSelectedTrip((prev: any) => ({ ...prev, podReceivedDate: new Date().toISOString(), status: "Closed" }));
      }
      alert("✅ POD Approved successfully! The trip is now closed and ready for customer billing.");
    } catch (e) {
      console.error("Failed to approve POD:", e);
      alert("Failed to approve POD.");
    } finally {
      setApproving(false);
    }
  };

  const handleAdminUploadClick = (trip: any) => {
    setUploadingTrip(trip);
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !uploadingTrip) return;

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("entityType", "POD");
      formData.append("entityId", uploadingTrip.id.toString());
      formData.append("documentType", "DeliveryReceipt");

      const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
      const apiUrl = getApiBaseUrl();
      const uploadRes = await fetch(`${apiUrl}/Documents/Upload`, {
        method: "POST",
        headers: {
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: formData
      });
      
      if (!uploadRes.ok) throw new Error("File upload failed");
      const uploadData = await uploadRes.json();

      await fetchApi(`/Documents/pod/submit/${uploadingTrip.podMagicLinkToken}`, {
        method: "POST",
        body: JSON.stringify({ fileUrl: uploadData.fileUrl || "/dummy-pod.jpg" })
      });

      alert("✅ POD uploaded successfully! It is now ready for verification.");
      loadData();
    } catch (err) {
      console.error("Admin upload failed:", err);
      alert("Failed to upload document. Please check file format and try again.");
    } finally {
      setIsUploading(false);
      setUploadingTrip(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const openWhatsAppModal = (trip: any) => {
    setWhatsAppModalTrip(trip);
    setCustomPhone(trip.driver?.phone || "");
  };

  const sendWhatsAppLink = async (trip: any, phoneOverride?: string) => {
    const phone = (phoneOverride || trip.driver?.phone || "").replace(/\D/g, "");
    if (!phone) {
      openWhatsAppModal(trip);
      return;
    }
    const origin = typeof window !== 'undefined' ? window.location.origin : "";
    const magicLink = `${origin}/pod/${trip.podMagicLinkToken}`;
    const driverName = trip.driver?.name || "Driver Partner";
    const tripNum = trip.id >= 1000 ? `TRP-${trip.id}` : `TRP-${1000 + trip.id}`;
    const route = `${trip.indent?.source || "Source"} to ${trip.indent?.destination || "Destination"}`;
    const messageBody =
      `Hello ${driverName},\n\nPlease upload the signed Delivery Receipt / POD for ${tripNum} (${route}) using this link:\n👉 ${magicLink}\n\nClick link, take photo, and submit. Thank you!`;

    setSendingWhatsApp(true);
    try {
      const res: any = await sendWhatsAppMessage({
        phoneNumber: phone,
        recipientName: driverName,
        templateName: "pod_reminder",
        message: messageBody,
        relatedTripId: trip.id,
      });
      setWhatsAppModalTrip(null);
      if (res?.success) {
        alert(`✅ POD magic upload link dispatched directly via WhatsApp Business API to ${driverName} (+91 ${phone.slice(-10)})!`);
      } else {
        alert(res?.errorMessage || "WhatsApp API dispatch failed.");
      }
    } catch (err: any) {
      alert(err?.message || "Failed to dispatch WhatsApp POD link.");
    } finally {
      setSendingWhatsApp(false);
    }
  };

  return (
    <div className="relative h-full flex flex-col space-y-4">
      <input 
        type="file" 
        ref={fileInputRef} 
        onChange={handleFileChange} 
        className="hidden" 
        accept="image/*,.pdf" 
      />

      {/* HEADER SECTION */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-1 shrink-0">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-disp font-bold text-2xl sm:text-[28px] text-slate-900 tracking-tight leading-tight">Proof of Delivery (POD)</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
              Operations Control
            </span>
          </div>
          <p className="text-xs sm:text-[14px] text-slate-500 mt-1 font-medium">
            Review driver submissions, verify stamps & signatures, and release trips for customer billing.
          </p>
        </div>
        
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <div className="relative flex items-center flex-1 sm:flex-initial">
            <Search className="w-[16px] h-[16px] text-slate-400 absolute left-[14px] top-1/2 -translate-y-1/2 pointer-events-none" />
            <input 
              type="text" 
              placeholder="Search by trip #, customer, route, vehicle, driver..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full sm:w-[260px] md:w-[300px] h-[40px] bg-white border border-slate-200 rounded-[12px] pl-[40px] pr-[34px] text-xs sm:text-[13px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all shadow-sm"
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
            title="Refresh POD list"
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
          All Deliveries
          <span className={`px-1.5 py-0.2 rounded-full text-[11px] ${statusFilter === "ALL" ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-600"}`}>
            {counts.all}
          </span>
        </button>

        <button
          onClick={() => setStatusFilter("PENDING_REVIEW")}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
            statusFilter === "PENDING_REVIEW"
              ? "bg-amber-500 text-white shadow-sm shadow-amber-500/20"
              : "bg-white text-amber-700 hover:bg-amber-50 border border-amber-200"
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
          Pending Review
          <span className={`px-1.5 py-0.2 rounded-full text-[11px] ${statusFilter === "PENDING_REVIEW" ? "bg-amber-600 text-white" : "bg-amber-100 text-amber-800"}`}>
            {counts.pending}
          </span>
        </button>

        <button
          onClick={() => setStatusFilter("AWAITING_UPLOAD")}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
            statusFilter === "AWAITING_UPLOAD"
              ? "bg-blue-600 text-white shadow-sm shadow-blue-600/20"
              : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          Awaiting Driver Upload
          <span className={`px-1.5 py-0.2 rounded-full text-[11px] ${statusFilter === "AWAITING_UPLOAD" ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-600"}`}>
            {counts.awaiting}
          </span>
        </button>

        <button
          onClick={() => setStatusFilter("VERIFIED")}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
            statusFilter === "VERIFIED"
              ? "bg-emerald-600 text-white shadow-sm shadow-emerald-600/20"
              : "bg-white text-emerald-700 hover:bg-emerald-50 border border-emerald-200"
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          Verified & Ready to Bill
          <span className={`px-1.5 py-0.2 rounded-full text-[11px] ${statusFilter === "VERIFIED" ? "bg-emerald-700 text-white" : "bg-emerald-100 text-emerald-800"}`}>
            {counts.verified}
          </span>
        </button>
      </div>

      {/* MAIN CONTENT AREA */}
      {viewMode === 'list' ? (
        <div className="bg-white border border-slate-200 rounded-[16px] overflow-hidden shadow-sm flex-1 flex flex-col">
          <div className="overflow-auto flex-1">
            <ProtoTable headers={["TRIP ID", "CUSTOMER", "ROUTE", "DRIVER & VEHICLE", "TRIP STATUS", "POD STATUS", "ACTIONS"]}>
              {loading ? (
                <tr>
                  <Td colSpan={7} className="text-center py-16">
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <Loader2 className="w-10 h-10 mb-3 animate-spin text-slate-300" />
                      <span className="text-[14px] font-medium">Loading POD Data...</span>
                    </div>
                  </Td>
                </tr>
              ) : filteredTrips.length === 0 ? (
                <tr>
                  <Td colSpan={7} className="text-center py-20">
                    <div className="flex flex-col items-center justify-center">
                      <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-4 border border-slate-100">
                        <Camera className="w-8 h-8 text-slate-300" />
                      </div>
                      <h3 className="text-[16px] font-bold text-slate-800 mb-1">
                        {searchQuery ? "No matching trips found" : "No Trips in this Filter"}
                      </h3>
                      <p className="text-[14px] text-slate-500 max-w-sm mx-auto mb-4">
                        {searchQuery 
                          ? `No trips matched "${searchQuery}".` 
                          : "No trips currently match the selected POD status filter."}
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
                filteredTrips.map((trip) => {
                  const tripNum = trip.id >= 1000 ? `TRP-${trip.id}` : `TRP-${1000 + trip.id}`;
                  const isVerified = Boolean(trip.podReceivedDate);
                  const isPending = Boolean(trip.podUploadedDate && !trip.podReceivedDate);
                  const isAwaiting = !trip.podUploadedDate && !trip.podReceivedDate;
                  const customerId = trip.indent?.customerId || trip.indent?.customer?.id;

                  return (
                    <tr key={trip.id} className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 last:border-0">
                      <Td className="font-mono text-[13px] font-bold text-slate-900">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Link href={`/trips/${trip.id}/lr`} className="hover:text-blue-600 hover:underline">
                            {tripNum}
                          </Link>
                          {trip.indent?.warehouseLocation && (
                            <>
                              {(trip.legType === "InboundLeg1" || trip.serviceScope === "SourceToHub") && (
                                <span className="px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded text-[9px] font-bold uppercase">Leg 1</span>
                              )}
                              {trip.legType === "OutboundLeg2" && (
                                <span className="px-1.5 py-0.5 bg-purple-100 text-purple-700 rounded text-[9px] font-bold uppercase">Leg 2</span>
                              )}
                              {trip.legType !== "InboundLeg1" && trip.legType !== "OutboundLeg2" && trip.serviceScope !== "SourceToHub" && (
                                <span className="px-1.5 py-0.5 bg-emerald-100 text-emerald-700 rounded text-[9px] font-bold uppercase">Full Route</span>
                              )}
                            </>
                          )}
                        </div>
                      </Td>
                      <Td className="font-semibold text-slate-800 text-[13px] whitespace-nowrap">
                        {trip.indent?.customer?.name || "Unknown Customer"}
                      </Td>
                      <Td>
                        {trip.indent?.warehouseLocation ? (
                          <div className="flex flex-col gap-1 min-w-[240px]">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[13px] font-medium text-slate-700">{trip.indent.source}</span>
                              <span className="text-slate-300">→</span>
                              <span className="text-[11px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                {trip.indent.warehouseLocation} (Hub)
                              </span>
                              <span className="text-slate-300">→</span>
                              <span className="text-[13px] font-medium text-slate-700">{trip.indent.destination}</span>
                            </div>
                            <div>
                              {trip.legType === 'InboundLeg1' || trip.serviceScope === 'SourceToHub' ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                  📍 Leg 1: {trip.indent.source} → {trip.indent.warehouseLocation} (Hub)
                                </span>
                              ) : trip.legType === 'OutboundLeg2' ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                                  📍 Leg 2: {trip.indent.warehouseLocation} (Hub) → {trip.indent.destination}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  🛣️ Entire Route: {trip.indent.source} → {trip.indent.destination}
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 min-w-[180px]">
                            <span className="text-[13px] font-medium text-slate-700">{trip.indent?.source || "—"}</span>
                            <span className="text-slate-300">→</span>
                            <span className="text-[13px] font-medium text-slate-700">{trip.indent?.destination || "—"}</span>
                          </div>
                        )}
                      </Td>
                      <Td>
                        <div className="flex flex-col gap-0.5">
                          <span className="font-semibold text-slate-800 text-[13px]">{trip.driver?.name || "—"}</span>
                          <span className="font-mono text-[11px] text-slate-500 font-medium">
                            {trip.vehicle?.vehicleNumber || trip.vehicle?.rcNumber || "—"}
                            {trip.driver?.phone && <span className="ml-1 text-slate-400">({trip.driver.phone})</span>}
                          </span>
                        </div>
                      </Td>
                      <Td>
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border ${
                          trip.status === "Delivered" 
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                            : trip.status === "Closed"
                              ? 'bg-slate-100 text-slate-700 border-slate-200'
                              : trip.status === "Started" || trip.status === "InTransit"
                                ? 'bg-sky-50 text-sky-700 border-sky-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}>
                          {trip.status}
                        </span>
                      </Td>
                      <Td>
                        {isVerified ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200">
                            <CheckCircle className="w-3.5 h-3.5 text-emerald-600" /> Verified & Closed
                          </span>
                        ) : isPending ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200">
                            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" /> Pending Review
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200">
                            <Clock className="w-3 h-3 text-slate-400" /> Awaiting Upload
                          </span>
                        )}
                      </Td>
                      <Td>
                        <div className="flex items-center gap-2 flex-wrap">
                          {isAwaiting && (
                            <>
                              <button 
                                onClick={() => sendWhatsAppLink(trip)}
                                className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 shadow-sm"
                                title="Send magic upload link to driver via WhatsApp"
                              >
                                <MessageCircle className="w-3.5 h-3.5 text-emerald-600" /> WhatsApp Link
                              </button>
                              <a 
                                href={`/pod/${trip.podMagicLinkToken}`} 
                                target="_blank"
                                className="bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1 shadow-sm"
                                title="Open driver mobile view"
                              >
                                <Smartphone className="w-3.5 h-3.5 text-slate-500" />
                              </a>
                              <button 
                                onClick={() => handleAdminUploadClick(trip)}
                                disabled={isUploading && uploadingTrip?.id === trip.id}
                                className="bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                                title="Upload POD directly as admin"
                              >
                                {isUploading && uploadingTrip?.id === trip.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
                                ) : (
                                  <UploadCloud className="w-3.5 h-3.5 text-blue-600" />
                                )} 
                                Upload
                              </button>
                            </>
                          )}

                          {isPending && (
                            <button 
                              onClick={() => openVerifyPanel(trip)}
                              className="bg-amber-500 hover:bg-amber-600 text-white px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 shadow-sm shadow-amber-500/20"
                            >
                              <ImageIcon className="w-3.5 h-3.5" /> Review POD
                            </button>
                          )}

                          {isVerified && (
                            <div className="flex items-center gap-2">
                              <button 
                                onClick={() => openVerifyPanel(trip)}
                                className="bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
                              >
                                <CheckCircle className="w-3.5 h-3.5 text-emerald-600" /> View POD
                              </button>
                              {customerId && !trip.invoiceId && (
                                <Link
                                  href={`/payments/invoices?customerId=${customerId}`}
                                  className="bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 transition-colors shadow-sm"
                                  title="Raise invoice for this customer"
                                >
                                  <Receipt className="w-3.5 h-3.5 text-blue-600" /> Raise Invoice
                                </Link>
                              )}
                            </div>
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
        /* GRID VIEW */
        <div className="flex flex-col min-h-0 flex-1">
          {loading ? (
            <div className="flex justify-center p-16">
              <Loader2 className="animate-spin text-blue-600 w-8 h-8" />
            </div>
          ) : filteredTrips.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-20 flex flex-col items-center justify-center text-center mt-2">
              <div className="w-16 h-16 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mb-6">
                <Camera className="w-8 h-8 text-slate-300" />
              </div>
              <h3 className="text-[16px] font-bold text-slate-800 mb-1">
                {searchQuery ? "No matching trips found" : "No Trips in this Filter"}
              </h3>
              <p className="text-[14px] text-slate-500 max-w-sm mx-auto mb-4">
                {searchQuery 
                  ? `No trips matched "${searchQuery}".` 
                  : "No trips currently match the selected POD status filter."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredTrips.map(trip => {
                const tripNum = trip.id >= 1000 ? `TRP-${trip.id}` : `TRP-${1000 + trip.id}`;
                const isVerified = Boolean(trip.podReceivedDate);
                const isPending = Boolean(trip.podUploadedDate && !trip.podReceivedDate);
                const isAwaiting = !trip.podUploadedDate && !trip.podReceivedDate;
                const customerId = trip.indent?.customerId || trip.indent?.customer?.id;

                return (
                  <div key={trip.id} className="bg-white rounded-2xl p-0 shadow-sm border border-slate-200 overflow-hidden flex flex-col hover:shadow-md transition-shadow">
                    {/* Card Header */}
                    <div className="bg-slate-50/80 p-4 border-b border-slate-100 flex justify-between items-center">
                      <div className="flex items-center gap-3">
                        <div className="bg-blue-100 text-blue-700 p-2 rounded-xl">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="font-mono font-bold text-slate-900 text-sm flex items-center gap-1.5 flex-wrap">
                            <Link href={`/trips/${trip.id}/lr`} className="hover:text-blue-600 hover:underline font-bold">
                              {tripNum}
                            </Link>
                            {trip.indent?.warehouseLocation && (
                              <span className="px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded text-[9px] font-bold uppercase">
                                {trip.legType === "InboundLeg1" ? "Leg 1" : trip.legType === "OutboundLeg2" ? "Leg 2" : "Hub"}
                              </span>
                            )}
                          </div>
                          <div className="text-[12px] text-slate-600 font-semibold mt-0.5 line-clamp-1">{trip.indent?.customer?.name || "Unknown Customer"}</div>
                        </div>
                      </div>
                      
                      {isVerified ? (
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Verified
                        </span>
                      ) : isPending ? (
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 animate-pulse">
                          Pending Review
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                          Awaiting Upload
                        </span>
                      )}
                    </div>
                    
                    {/* Card Route */}
                    <div className="px-5 py-4 border-b border-slate-100 border-dashed">
                      <div className="flex items-center justify-between text-xs text-slate-500 mb-1 font-semibold">
                        <span>ORIGIN</span>
                        <span>DESTINATION</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-slate-800 text-sm truncate">{trip.indent?.source || "—"}</div>
                        <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                        <div className="font-bold text-slate-800 text-sm truncate text-right">{trip.indent?.destination || "—"}</div>
                      </div>
                    </div>
                    
                    {/* Card Details */}
                    <div className="px-5 py-3.5 bg-slate-50/40 flex-1 grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Driver</div>
                        <div className="font-semibold text-slate-800 mt-0.5">{trip.driver?.name || "—"}</div>
                        <div className="text-slate-500 text-[11px]">{trip.driver?.phone || "No phone"}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Vehicle</div>
                        <div className="font-mono text-slate-800 font-semibold mt-0.5">{trip.vehicle?.vehicleNumber || trip.vehicle?.rcNumber || "—"}</div>
                        <div className="text-slate-500 text-[11px]">{trip.status}</div>
                      </div>
                    </div>
                    
                    {/* Card Actions */}
                    <div className="p-4 bg-white border-t border-slate-100 flex flex-col gap-2">
                      {isAwaiting && (
                        <div className="grid grid-cols-2 gap-2">
                          <button 
                            onClick={() => sendWhatsAppLink(trip)}
                            className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold py-2 rounded-xl transition-all text-xs flex items-center justify-center gap-1.5 border border-emerald-200"
                          >
                            <MessageCircle className="w-4 h-4 text-emerald-600" /> WhatsApp Link
                          </button>
                          <button 
                            onClick={() => handleAdminUploadClick(trip)}
                            disabled={isUploading && uploadingTrip?.id === trip.id}
                            className="bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold py-2 rounded-xl transition-all text-xs flex items-center justify-center gap-1.5 border border-blue-200 disabled:opacity-50"
                          >
                            {isUploading && uploadingTrip?.id === trip.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <UploadCloud className="w-4 h-4 text-blue-600" />
                            )}
                            Upload File
                          </button>
                        </div>
                      )}

                      {isPending && (
                        <button 
                          onClick={() => openVerifyPanel(trip)}
                          className="w-full bg-amber-500 hover:bg-amber-600 text-white font-bold py-2.5 rounded-xl transition-all text-xs flex items-center justify-center gap-2 shadow-sm shadow-amber-500/20"
                        >
                          <ImageIcon className="w-4 h-4" /> Review Driver Submission
                        </button>
                      )}

                      {isVerified && (
                        <div className="flex gap-2">
                          <button 
                            onClick={() => openVerifyPanel(trip)}
                            className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold py-2 rounded-xl transition-all text-xs flex items-center justify-center gap-1.5"
                          >
                            <CheckCircle className="w-4 h-4 text-emerald-600" /> View Document
                          </button>
                          {customerId && !trip.invoiceId && (
                            <Link
                              href={`/payments/invoices?customerId=${customerId}`}
                              className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 rounded-xl transition-all text-xs flex items-center justify-center gap-1.5 shadow-sm"
                            >
                              <Receipt className="w-4 h-4" /> Raise Invoice
                            </Link>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* DRIVER WHATSAPP PHONE MODAL */}
      {whatsAppModalTrip && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center gap-2 text-emerald-600 font-bold text-lg">
                <MessageCircle className="w-5 h-5" /> Send POD Link to Driver
              </div>
              <button 
                onClick={() => setWhatsAppModalTrip(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            
            <p className="text-xs text-slate-500 mb-4 leading-relaxed">
              Dispatch direct magic upload link to driver for{" "}
              <strong className="text-slate-800">
                {whatsAppModalTrip.id >= 1000 ? `TRP-${whatsAppModalTrip.id}` : `TRP-${1000 + whatsAppModalTrip.id}`}
              </strong>
              . The driver doesn&apos;t need to log in to upload.
            </p>

            <div className="space-y-3 mb-5">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Driver Name
                </label>
                <input 
                  type="text" 
                  value={whatsAppModalTrip.driver?.name || "Driver"} 
                  disabled
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm text-slate-700 font-semibold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  WhatsApp Mobile Number (10 digits)
                </label>
                <div className="flex items-center gap-2">
                  <span className="bg-slate-100 border border-slate-200 text-slate-700 px-3 py-2 rounded-xl text-sm font-bold">
                    +91
                  </span>
                  <input 
                    type="tel"
                    placeholder="9876543210"
                    value={customPhone}
                    onChange={(e) => setCustomPhone(e.target.value)}
                    className="flex-1 border border-slate-200 rounded-xl px-3.5 py-2 text-sm text-slate-900 font-bold focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none"
                    autoFocus
                  />
                </div>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => setWhatsAppModalTrip(null)}
                className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 py-2.5 rounded-xl text-xs font-bold transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => sendWhatsAppLink(whatsAppModalTrip, customPhone)}
                disabled={!customPhone.trim() || sendingWhatsApp}
                className="flex-[2] bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 rounded-xl text-xs font-bold transition-all shadow-sm shadow-emerald-600/20 flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {sendingWhatsApp ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageCircle className="w-4 h-4" />}
                {sendingWhatsApp ? "Sending via API..." : "Send Direct via WhatsApp"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OVERLAY FOR SLIDE PANEL */}
      <div 
        className={`fixed inset-0 bg-slate-900/30 backdrop-blur-sm z-40 transition-opacity duration-300 ${isVerifyPanelOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
        onClick={() => setIsVerifyPanelOpen(false)}
      />

      {/* REVIEW POD PANEL */}
      <div 
        className={`fixed top-0 right-0 h-full w-full sm:w-[580px] md:w-[640px] max-w-full bg-white shadow-2xl z-50 transform transition-transform duration-300 ease-in-out flex flex-col border-l border-slate-200 ${isVerifyPanelOpen ? 'translate-x-0' : 'translate-x-full'}`}
      >
        <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Camera className="w-5 h-5 text-blue-600" /> POD Verification Drawer
              </h2>
              {selectedTrip?.podReceivedDate ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                  Approved
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 animate-pulse">
                  Action Required
                </span>
              )}
            </div>
            <div className="text-[13px] text-slate-500 mt-1 font-medium flex items-center gap-2 flex-wrap">
              <span className="font-mono font-bold text-slate-800">
                {selectedTrip?.id >= 1000 ? `TRP-${selectedTrip.id}` : `TRP-${1000 + (selectedTrip?.id || 0)}`}
              </span>
              <span className="text-slate-300">•</span>
              <span className="font-semibold text-slate-800">{selectedTrip?.indent?.customer?.name || "Customer"}</span>
            </div>
          </div>
          <button 
            onClick={() => setIsVerifyPanelOpen(false)}
            className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 bg-slate-50/30">
          {loadingDocs ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-400">
              <Loader2 className="w-10 h-10 mb-3 animate-spin text-slate-300" />
              <span className="text-[14px] font-medium">Loading Images & Documents...</span>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Trip Context Card */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Trip Transit Summary</div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400">Route:</span>{" "}
                    <span className="font-bold text-slate-800">{selectedTrip?.indent?.source} → {selectedTrip?.indent?.destination}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Vehicle:</span>{" "}
                    <span className="font-mono font-bold text-slate-800">{selectedTrip?.vehicle?.vehicleNumber || "—"}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Driver:</span>{" "}
                    <span className="font-semibold text-slate-800">{selectedTrip?.driver?.name || "—"} ({selectedTrip?.driver?.phone || "No phone"})</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Status:</span>{" "}
                    <span className="font-bold text-blue-600">{selectedTrip?.status}</span>
                  </div>
                </div>
              </div>

              {selectedTrip?.podReceivedDate ? (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-4 rounded-xl text-sm flex gap-3 shadow-sm">
                  <CheckCircle className="w-5 h-5 shrink-0 text-emerald-600" />
                  <div>
                    <p className="font-bold mb-1">POD Verified & Trip Closed</p>
                    <p className="text-emerald-700/80 text-[13px] leading-relaxed">
                      This delivery document has been verified by dispatch operations. The trip is officially marked Closed and is immediately eligible for Customer Invoicing.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="bg-amber-50 border border-amber-200 text-amber-800 p-4 rounded-xl text-sm flex gap-3 shadow-sm">
                  <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-bold mb-1">POD Review Checklist</p>
                    <ul className="text-amber-700/90 text-xs space-y-1 list-disc list-inside mt-1">
                      <li>Confirm consignee receiving stamp or seal is legible.</li>
                      <li>Verify receiver signature with date of receipt.</li>
                      <li>Check that damage or shortages remarks match delivery notes.</li>
                    </ul>
                  </div>
                </div>
              )}

              {/* Uploaded Documents List */}
              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                    Uploaded Proof Documents ({tripDocuments.length})
                  </h3>
                  {selectedTrip && (
                    <button
                      onClick={() => handleAdminUploadClick(selectedTrip)}
                      disabled={isUploading}
                      className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1"
                    >
                      <UploadCloud className="w-3.5 h-3.5" /> + Add Another Copy
                    </button>
                  )}
                </div>

                {tripDocuments.length > 0 ? (
                  tripDocuments.map((doc: any) => {
                    const backendHost = getBackendOrigin();
                    const filePreviewUrl = doc.fileUrl?.startsWith("http") ? doc.fileUrl : `${backendHost}${doc.fileUrl}`;
                    const isPdf = doc.fileUrl?.toLowerCase().endsWith(".pdf");

                    return (
                      <div key={doc.id} className="border border-slate-200 rounded-2xl overflow-hidden group bg-white shadow-sm hover:shadow-md transition-shadow">
                        <div className="bg-slate-100 flex items-center justify-center relative min-h-[360px] max-h-[500px] overflow-hidden">
                          {isPdf ? (
                            <div className="flex flex-col items-center justify-center p-8 text-center">
                              <FileText className="w-16 h-16 text-red-500 mb-2" />
                              <span className="font-bold text-sm text-slate-800">PDF Document</span>
                              <span className="text-xs text-slate-500 mt-1">Click below to open and inspect full PDF</span>
                              <a
                                href={filePreviewUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm"
                              >
                                <ExternalLink className="w-3.5 h-3.5" /> Open Full PDF
                              </a>
                            </div>
                          ) : (
                            <img 
                              src={filePreviewUrl} 
                              alt="POD Document" 
                              className="max-h-[500px] w-auto max-w-full object-contain cursor-zoom-in"
                              onClick={() => window.open(filePreviewUrl, '_blank')}
                            />
                          )}
                          <a 
                            href={filePreviewUrl} 
                            target="_blank"
                            rel="noreferrer"
                            className="absolute top-4 right-4 bg-white/95 backdrop-blur p-2.5 rounded-xl shadow-sm text-slate-600 hover:text-blue-600 opacity-90 hover:opacity-100 transition-all hover:scale-105"
                            title="Open high-resolution view"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                        </div>
                        <div className="p-4 bg-white border-t border-slate-100 flex justify-between items-center text-xs">
                          <div>
                            <div className="font-bold text-slate-400 uppercase tracking-wider text-[10px]">Document Type</div>
                            <div className="font-semibold text-slate-800 mt-0.5">{doc.documentType || "Delivery Receipt (POD)"}</div>
                          </div>
                          <div className="text-right">
                            <div className="font-bold text-slate-400 uppercase tracking-wider text-[10px]">Uploaded At</div>
                            <div className="font-semibold text-slate-700 mt-0.5">{new Date(doc.createdAt).toLocaleString()}</div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="text-center p-12 border-2 border-dashed border-slate-200 rounded-2xl bg-white">
                    <XCircle className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                    <p className="text-slate-700 font-bold mb-1">No POD uploaded yet</p>
                    <p className="text-slate-500 text-xs mb-4">You can dispatch a magic link to the driver or upload a scan manually.</p>
                    {selectedTrip && (
                      <div className="flex justify-center gap-2">
                        <button
                          onClick={() => sendWhatsAppLink(selectedTrip)}
                          className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5"
                        >
                          <MessageCircle className="w-4 h-4 text-emerald-600" /> WhatsApp Link
                        </button>
                        <button
                          onClick={() => handleAdminUploadClick(selectedTrip)}
                          className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5"
                        >
                          <UploadCloud className="w-4 h-4" /> Upload Document
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Action Bottom Bar */}
        <div className="p-5 border-t border-slate-100 bg-white flex items-center gap-3 shrink-0">
          <button 
            onClick={() => setIsVerifyPanelOpen(false)}
            className="flex-1 bg-white border border-slate-200 text-slate-700 font-bold py-3 rounded-xl hover:bg-slate-50 transition-colors shadow-sm text-xs sm:text-sm"
          >
            Close
          </button>

          {!selectedTrip?.podReceivedDate && selectedTrip && (
            <button 
              onClick={() => handleApprove(selectedTrip.id)}
              disabled={approving || tripDocuments.length === 0}
              className="flex-[2] bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-xl transition-all shadow-md shadow-emerald-600/20 flex justify-center items-center gap-2 text-xs sm:text-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {approving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
              Verify POD & Close Trip
            </button>
          )}

          {selectedTrip?.podReceivedDate && (
            <Link
              href={`/payments/invoices?customerId=${selectedTrip?.indent?.customerId || selectedTrip?.indent?.customer?.id}`}
              className="flex-[2] bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl transition-all shadow-md shadow-blue-600/20 flex justify-center items-center gap-2 text-xs sm:text-sm"
            >
              <Receipt className="w-4 h-4" />
              Raise Customer Invoice Now
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
