"use client";

import { useEffect, useState, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { fetchApi, assignTrip, notifyTripDriverWhatsApp } from "@/lib/api";
import { ProtoTable, Td } from "@/components/PrototypeUI";
import { 
  Search, 
  Grid, 
  List, 
  Plus, 
  X, 
  Handshake, 
  Box, 
  Activity,
  MessageSquare,
  Phone,
  Copy,
  Check,
  ExternalLink,
  Navigation,
  CheckCircle2,
  Share2,
  Truck,
  TrendingUp,
  AlertTriangle,
  Building2,
  Users,
  ShieldAlert,
  Percent,
  DollarSign
} from "lucide-react";
import { formatTime12H } from "@/lib/utils";
import Link from "next/link";
import { toast } from "sonner";

function AssignmentContent() {
  const searchParams = useSearchParams();
  const queryIndentId = searchParams.get("indentId");

  const [indents, setIndents] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  
  const [loading, setLoading] = useState(true);
  const [selectedIndent, setSelectedIndent] = useState<any | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSidePanelOpen, setIsSidePanelOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');

  // Fleet Allocation Mode: 'OWN' vs 'VENDOR'
  const [fleetMode, setFleetMode] = useState<'OWN' | 'VENDOR'>('OWN');

  // Modal shown after successful assignment with Driver GPS Tracking link
  const [assignedTripResult, setAssignedTripResult] = useState<any | null>(null);
  const [copiedModalLink, setCopiedModalLink] = useState(false);
  const [sendingWaDispatch, setSendingWaDispatch] = useState(false);
  const [waDispatchResult, setWaDispatchResult] = useState<string | null>(null);

  // Proximity sorting state for pickup location
  const [vehicleProximityMap, setVehicleProximityMap] = useState<Map<number, { distKm?: number; isNearby?: boolean }>>(new Map());
  const [isCalculatingProximity, setIsCalculatingProximity] = useState(false);
  const [pickupLocationName, setPickupLocationName] = useState<string>("");

  const [formData, setFormData] = useState({
    vendorId: "",
    vehicleId: "",
    driverId: "",
    bookingType: "Fixed",
    ratePerTon: "0",
    fixedRate: "0",
    advanceAmount: "0",
    advancePercent: 90,
    supplierPaymentTo: "Vendor",
    startingKM: "",
    tripStartDate: new Date().toISOString().split('T')[0],
    ewayBillNumber: "",
    ewayBillConsignmentValue: "",
    ewayBillValidUntil: "",
  });

  const filteredIndents = useMemo(() => {
    return indents.filter((item) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        item.id?.toString().toLowerCase().includes(q) ||
        `ind-${1000 + item.indentId}`.toLowerCase().includes(q) ||
        (item.tripId ? `trp-${1000 + item.tripId}`.toLowerCase().includes(q) : false) ||
        item.customer?.name?.toLowerCase().includes(q) ||
        item.source?.toLowerCase().includes(q) ||
        item.destination?.toLowerCase().includes(q) ||
        item.warehouseLocation?.toLowerCase().includes(q) ||
        item.vehicleType?.toLowerCase().includes(q) ||
        item.material?.toLowerCase().includes(q) ||
        item.status?.toLowerCase().includes(q)
      );
    });
  }, [indents, searchQuery]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [indData, venData, vehData, drvData, tripsData] = await Promise.all([
        fetchApi("/Indents"),
        fetchApi("/Vendors"),
        fetchApi("/Vehicles"),
        fetchApi("/Drivers"),
        fetchApi("/Trips")
      ]);
      
      const indentsMap = (indData || []).reduce((acc: any, i: any) => {
        acc[i.id] = i;
        return acc;
      }, {});

      const items: any[] = [];

      // 1. Process Indents for Leg 1 (or Direct / EntireRoute)
      (indData || []).forEach((indent: any) => {
        const indentTrips = (tripsData || []).filter((t: any) => t.indentId === indent.id);
        const leg1Trip = indentTrips.find((t: any) => t.legType === "InboundLeg1" || (!t.legType && !t.parentTripId) || t.legType === "Direct" || t.legType === "EntireRoute");

        if (!leg1Trip && (indent.status === "New" || indent.status === "Pending" || indent.status === "Unassigned")) {
          items.push({
            id: `ind-${indent.id}-leg1`,
            indentId: indent.id,
            tripId: null,
            legType: indent.warehouseLocation ? "InboundLeg1" : "Direct",
            serviceScope: null,
            customer: indent.customer,
            customerRate: indent.customerRate || 0,
            source: indent.source,
            destination: indent.destination,
            finalDestination: indent.destination,
            warehouseLocation: indent.warehouseLocation,
            vehicleType: indent.vehicleType,
            weight: indent.weight,
            material: indent.material,
            loadingDate: indent.loadingDate,
            loadingTime: indent.loadingTime,
            status: "Pending Assignment",
            indent: indent,
            trip: null
          });
        } else if (leg1Trip && (!leg1Trip.vehicleId || !leg1Trip.driverId || leg1Trip.status === "Pending Assignment")) {
          items.push({
            id: `trip-${leg1Trip.id}`,
            indentId: indent.id,
            tripId: leg1Trip.id,
            legType: leg1Trip.legType || (indent.warehouseLocation ? (leg1Trip.serviceScope === "SourceToHub" ? "InboundLeg1" : "EntireRoute") : "Direct"),
            serviceScope: leg1Trip.serviceScope,
            customer: indent.customer,
            customerRate: leg1Trip.customerRate || indent.customerRate || 0,
            source: indent.source,
            destination: indent.destination,
            finalDestination: indent.destination,
            warehouseLocation: indent.warehouseLocation,
            vehicleType: indent.vehicleType,
            weight: indent.weight,
            material: indent.material,
            loadingDate: indent.loadingDate,
            loadingTime: indent.loadingTime,
            status: "Pending Assignment",
            indent: indent,
            trip: leg1Trip
          });
        }
      });

      // 2. Process Leg 2 (Outbound from Hub) trips that need vehicle & driver assignment
      (tripsData || []).forEach((trip: any) => {
        if (trip.legType === "OutboundLeg2" && (!trip.vehicleId || !trip.driverId || trip.status === "Pending Assignment")) {
          const indent = trip.indent || indentsMap[trip.indentId];
          items.push({
            id: `trip-${trip.id}-leg2`,
            indentId: trip.indentId,
            tripId: trip.id,
            legType: "OutboundLeg2",
            serviceScope: trip.serviceScope,
            customer: indent?.customer,
            customerRate: trip.customerRate || indent?.customerRate || 0,
            source: indent?.source || trip.source,
            destination: indent?.destination || trip.destination,
            finalDestination: indent?.destination || trip.destination,
            warehouseLocation: indent?.warehouseLocation || trip.warehouseLocation,
            vehicleType: indent?.vehicleType || "Standard Truck",
            weight: indent?.weight || 0,
            material: indent?.material || "Cargo",
            loadingDate: trip.tripStartDate || indent?.loadingDate,
            loadingTime: indent?.loadingTime,
            status: "Pending Assignment",
            indent: indent,
            trip: trip
          });
        }
      });

      setIndents(items);
      setVendors(venData || []);
      setVehicles(vehData || []);
      setDrivers(drvData || []);

      // Auto-open panel if indentId was passed in query params
      if (queryIndentId) {
        const found = items.find(it => it.indentId === parseInt(queryIndentId) || it.tripId === parseInt(queryIndentId));
        if (found) {
          openAssignPanel(found);
        }
      }
    } catch (error) {
      console.error(error);
      toast.error("Failed to load assignment pool data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [queryIndentId]);

  const openAssignPanel = (item: any) => {
    setSelectedIndent(item);
    
    // Trigger pickup proximity discovery for vehicles
    const pickupLoc = item.legType === "OutboundLeg2" ? (item.warehouseLocation || item.source) : item.source;
    setPickupLocationName(pickupLoc || "");
    if (pickupLoc && pickupLoc.trim().length >= 3) {
      setIsCalculatingProximity(true);
      fetchApi(`/Vehicles/nearby?pincode=${encodeURIComponent(pickupLoc.trim())}&radiusKm=100`)
        .then((res: any) => {
          if (res) {
            const pMap = new Map<number, { distKm?: number; isNearby?: boolean }>();
            (res.nearbyVehicles || []).forEach((v: any) => {
              pMap.set(v.id, { distKm: v.distanceFromPincodeKm, isNearby: true });
            });
            (res.otherVehicles || []).forEach((v: any) => {
              pMap.set(v.id, { distKm: v.distanceFromPincodeKm, isNearby: false });
            });
            setVehicleProximityMap(pMap);
          }
        })
        .catch(() => {})
        .finally(() => setIsCalculatingProximity(false));
    } else {
      setVehicleProximityMap(new Map());
    }

    if (item.trip) {
      const isVendorTrip = !!item.trip.vendorId;
      setFleetMode(isVendorTrip ? 'VENDOR' : 'OWN');
      const baseRate = item.trip.fixedRate || item.trip.supplierRate || item.trip.freightCharges || 0;
      const calcAdvance = baseRate * 0.9;
      
      setFormData({
        vendorId: item.trip.vendorId?.toString() || "",
        vehicleId: item.trip.vehicleId?.toString() || "",
        driverId: item.trip.driverId?.toString() || "",
        bookingType: (item.trip.bookingType === "Contract" ? "Fixed" : item.trip.bookingType) || "Fixed",
        ratePerTon: item.trip.ratePerTon?.toString() || "0",
        fixedRate: baseRate.toString(),
        advanceAmount: item.trip.advanceAmount > 0 ? item.trip.advanceAmount.toString() : calcAdvance.toString(),
        advancePercent: 90,
        supplierPaymentTo: item.trip.supplierPaymentTo || (isVendorTrip ? "Vendor" : "Driver"),
        startingKM: item.trip.startingKM?.toString() || "",
        tripStartDate: item.trip.tripStartDate ? new Date(item.trip.tripStartDate).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
        ewayBillNumber: item.trip.ewayBillNumber || "",
        ewayBillConsignmentValue: item.trip.ewayBillConsignmentValue?.toString() || "",
        ewayBillValidUntil: item.trip.ewayBillValidUntil ? new Date(item.trip.ewayBillValidUntil).toISOString().slice(0, 16) : "",
      });
    } else {
      setFleetMode('OWN');
      setFormData({
        vendorId: "",
        vehicleId: "",
        driverId: "",
        bookingType: "Fixed",
        ratePerTon: "0",
        fixedRate: "0",
        advanceAmount: "0",
        advancePercent: 90,
        supplierPaymentTo: "Driver",
        startingKM: "",
        tripStartDate: new Date().toISOString().split('T')[0],
        ewayBillNumber: "",
        ewayBillConsignmentValue: "",
        ewayBillValidUntil: "",
      });
    }
    
    setIsSidePanelOpen(true);
  };

  // Filter vehicles by fleet mode
  const availableVehicles = useMemo(() => {
    if (fleetMode === 'OWN') {
      return vehicles.filter(v => !v.vendorId);
    }
    if (formData.vendorId) {
      return vehicles.filter(v => v.vendorId?.toString() === formData.vendorId);
    }
    return vehicles.filter(v => !!v.vendorId);
  }, [vehicles, fleetMode, formData.vendorId]);

  // Filter drivers by fleet mode
  const availableDrivers = useMemo(() => {
    if (fleetMode === 'OWN') {
      return drivers.filter(d => !d.vendorId);
    }
    if (formData.vendorId) {
      return drivers.filter(d => d.vendorId?.toString() === formData.vendorId);
    }
    return drivers.filter(d => !!d.vendorId);
  }, [drivers, fleetMode, formData.vendorId]);

  // When vehicle changes, auto-select associated driver
  const handleVehicleChange = (vId: string) => {
    const selectedVeh = vehicles.find(v => v.id.toString() === vId);
    let linkedDriverId = formData.driverId;

    if (selectedVeh) {
      // Find matching driver by license, owner, or vehicle reference
      const matchedDriver = drivers.find(d => 
        (d.vehicleId && d.vehicleId.toString() === vId) || 
        (selectedVeh.ownerName && d.name.toLowerCase().includes(selectedVeh.ownerName.toLowerCase()))
      );
      if (matchedDriver) {
        linkedDriverId = matchedDriver.id.toString();
      }
    }

    setFormData(prev => ({
      ...prev,
      vehicleId: vId,
      driverId: linkedDriverId
    }));
  };

  // Advance percentage shortcuts
  const applyAdvancePercent = (pct: number) => {
    const rate = fleetMode === 'OWN' ? 0 : (formData.bookingType === "PerTon" ? (parseFloat(formData.ratePerTon) || 0) * (selectedIndent?.weight || 0) : parseFloat(formData.fixedRate) || 0);
    const calculated = Math.round(rate * (pct / 100));
    setFormData(prev => ({
      ...prev,
      advancePercent: pct,
      advanceAmount: calculated.toString()
    }));
  };

  // Live Commercial Margin Calculation
  const commercialMargin = useMemo(() => {
    const customerRevenue = Number(selectedIndent?.customerRate || selectedIndent?.indent?.customerRate || 0);
    const supplierCost = fleetMode === 'OWN' 
      ? 0 
      : (formData.bookingType === "PerTon" 
          ? (parseFloat(formData.ratePerTon) || 0) * (selectedIndent?.weight || 0)
          : parseFloat(formData.fixedRate) || 0);
    
    const profit = Math.max(0, customerRevenue - supplierCost);
    const marginPct = customerRevenue > 0 ? ((profit / customerRevenue) * 100).toFixed(1) : "0.0";
    const isLossMaking = customerRevenue > 0 && supplierCost > customerRevenue;

    return {
      customerRevenue,
      supplierCost,
      profit,
      marginPct,
      isLossMaking
    };
  }, [selectedIndent, formData.bookingType, formData.fixedRate, formData.ratePerTon, fleetMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.vehicleId || !formData.driverId) {
      toast.error("Please select both a Vehicle and a Driver.");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: any = {
        indentId: selectedIndent.indentId,
        legType: selectedIndent.legType,
        serviceScope: selectedIndent.serviceScope,
        vehicleId: parseInt(formData.vehicleId),
        driverId: parseInt(formData.driverId),
        vendorId: fleetMode === 'OWN' ? null : (formData.vendorId ? parseInt(formData.vendorId) : null),
        bookingType: formData.bookingType,
        ratePerTon: fleetMode === 'OWN' ? 0 : parseFloat(formData.ratePerTon || "0"),
        fixedRate: fleetMode === 'OWN' ? 0 : parseFloat(formData.fixedRate || "0"),
        advanceAmount: parseFloat(formData.advanceAmount || "0"),
        supplierPaymentTo: fleetMode === 'OWN' ? "Driver" : formData.supplierPaymentTo,
        startingKM: formData.startingKM ? parseFloat(formData.startingKM) : null,
        tripStartDate: formData.tripStartDate ? new Date(formData.tripStartDate).toISOString() : new Date().toISOString(),
        ewayBillNumber: formData.ewayBillNumber.trim() || null,
        ewayBillConsignmentValue: formData.ewayBillConsignmentValue ? parseFloat(formData.ewayBillConsignmentValue) : null,
        ewayBillValidUntil: formData.ewayBillValidUntil ? new Date(formData.ewayBillValidUntil).toISOString() : null
      };

      if (selectedIndent.tripId) {
        payload.tripId = selectedIndent.tripId;
      }

      const res = await assignTrip(payload);
      toast.success(`Trip dispatched successfully!`);

      // Find driver and vehicle details for the post-assignment modal
      const assignedVeh = vehicles.find(v => v.id.toString() === formData.vehicleId);
      const assignedDrv = drivers.find(d => d.id.toString() === formData.driverId);

      setAssignedTripResult({
        tripId: res?.id || selectedIndent.tripId || 1001,
        vehicle: assignedVeh,
        driver: assignedDrv,
        indent: selectedIndent.indent || selectedIndent
      });

      setIsSidePanelOpen(false);
      loadData();
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || "Failed to assign trip");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto pb-12 space-y-6 animate-in fade-in duration-200">
      
      {/* 1. HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Truck className="w-5 h-5 text-blue-600" />
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">Fleet Assignment & Dispatch</h1>
          </div>
          <p className="text-xs sm:text-sm font-medium text-slate-500">
            Allocate own company assets or market vendors, verify proximity to loading point, and dispatch drivers.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/trips/indents"
            className="text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 px-3.5 py-2 rounded-xl transition-all"
          >
            ← View Indents
          </Link>
          <span className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-3 py-2 rounded-xl">
            {indents.length} Ready for Fleet
          </span>
        </div>
      </div>

      {/* 2. SEARCH & TOOLBAR */}
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200/90 p-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex items-center px-3 sm:px-4 gap-3 flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input 
            type="text" 
            placeholder="Search pending assignments by Indent ID, customer, route, cargo..." 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-transparent border-none focus:outline-none text-xs sm:text-sm text-slate-800 font-medium placeholder:text-slate-400 py-1.5"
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

        <div className="flex items-center gap-1.5 px-2 justify-end shrink-0">
          <button 
            onClick={() => setViewMode('list')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs transition-all ${viewMode === 'list' ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'text-slate-500 hover:bg-slate-50'}`}
          >
            <List className="w-3.5 h-3.5" /> Table
          </button>
          <button 
            onClick={() => setViewMode('grid')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs transition-all ${viewMode === 'grid' ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'text-slate-500 hover:bg-slate-50'}`}
          >
            <Grid className="w-3.5 h-3.5" /> Grid
          </button>
        </div>
      </div>

      {/* 3. ASSIGNMENT POOL CONTENT */}
      {loading ? (
        <div className="flex justify-center p-20 bg-white rounded-2xl border border-slate-200">
          <Activity className="animate-spin text-blue-600 w-8 h-8" />
        </div>
      ) : filteredIndents.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-16 flex flex-col items-center justify-center text-center">
          <div className="w-14 h-14 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mb-4">
            <Box className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900 mb-1">
            {searchQuery ? "No matching loads found" : "All Indents Assigned!"}
          </h3>
          <p className="text-slate-500 text-xs mb-6 max-w-sm">
            {searchQuery ? `No records matched "${searchQuery}".` : "There are currently no loads awaiting vehicle or driver dispatch."}
          </p>
          <Link
            href="/trips/indents"
            className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs px-5 py-2.5 rounded-xl shadow-xs"
          >
            + Create New Indent
          </Link>
        </div>
      ) : viewMode === 'list' ? (
        /* Table View */
        <div className="bg-white rounded-2xl shadow-xs border border-slate-200/90 overflow-hidden">
          <ProtoTable headers={["ORDER / INDENT #", "CUSTOMER", "ROUTE", "VEHICLE REQ.", "CARGO & WEIGHT", "SCHEDULE", "ACTIONS"]}>
            {filteredIndents.map((item) => (
              <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                <Td className="font-mono font-bold text-xs text-slate-900">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span>{item.tripId ? `TRP-${1000 + item.tripId}` : `IND-${1000 + item.indentId}`}</span>
                    {item.warehouseLocation && (
                      <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded text-[9px] font-bold">
                        {item.legType === "OutboundLeg2" ? "Leg 2" : "Leg 1"}
                      </span>
                    )}
                  </div>
                </Td>
                <Td className="font-semibold text-slate-800">
                  {item.customer?.name || "Spot Customer"}
                </Td>
                <Td className="text-xs">
                  {item.warehouseLocation ? (
                    <div className="flex items-center gap-1 font-medium text-slate-700">
                      <span>{item.source}</span>
                      <span className="text-slate-300">→</span>
                      <span className="font-bold text-amber-700 bg-amber-50 px-1 rounded border border-amber-200 text-[10px]">
                        {item.warehouseLocation}
                      </span>
                      <span className="text-slate-300">→</span>
                      <span>{item.destination}</span>
                    </div>
                  ) : (
                    <span>{item.source} → {item.destination}</span>
                  )}
                </Td>
                <Td className="text-xs font-semibold text-slate-700">
                  {item.vehicleType}
                </Td>
                <Td className="text-xs font-medium text-slate-600">
                  {item.material} • <strong className="text-slate-900">{item.weight}T</strong>
                </Td>
                <Td className="text-xs text-slate-600 whitespace-nowrap">
                  {item.loadingDate ? new Date(item.loadingDate).toLocaleDateString() : 'Immediate'}
                  {item.loadingTime && <span className="text-blue-600 font-bold ml-1">@{formatTime12H(item.loadingTime)}</span>}
                </Td>
                <Td>
                  <button 
                    onClick={() => openAssignPanel(item)}
                    className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-3.5 py-1.5 rounded-xl transition-all shadow-2xs flex items-center gap-1.5 active:scale-95"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Assign Fleet</span>
                  </button>
                </Td>
              </tr>
            ))}
          </ProtoTable>
        </div>
      ) : (
        /* Grid View */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 gap-5">
          {filteredIndents.map((item) => (
            <div 
              key={item.id}
              className="bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-md transition-all flex flex-col justify-between overflow-hidden group"
            >
              <div className="bg-slate-50/80 p-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <div className="font-mono font-black text-slate-900 text-sm">
                    {item.tripId ? `TRP-${1000 + item.tripId}` : `IND-${1000 + item.indentId}`}
                  </div>
                  <div className="text-[11px] text-slate-500 font-semibold">{item.customer?.name || "Spot Customer"}</div>
                </div>
                <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full uppercase">
                  Awaiting Fleet
                </span>
              </div>

              <div className="p-4 space-y-3 text-xs border-b border-slate-100">
                <div className="font-semibold text-slate-800 flex items-center gap-1 flex-wrap">
                  <span>{item.source}</span>
                  <span className="text-slate-300">→</span>
                  {item.warehouseLocation && (
                    <>
                      <span className="font-bold text-amber-700 bg-amber-50 px-1 py-0.5 rounded text-[10px] border border-amber-200">
                        {item.warehouseLocation}
                      </span>
                      <span className="text-slate-300">→</span>
                    </>
                  )}
                  <span>{item.destination}</span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-slate-600">
                  <div>Required: <strong className="text-slate-900">{item.vehicleType}</strong></div>
                  <div>Cargo: <strong className="text-slate-900">{item.weight}T ({item.material})</strong></div>
                  <div>Pickup: <strong className="text-slate-900">{item.loadingDate ? new Date(item.loadingDate).toLocaleDateString() : 'Today'}</strong></div>
                  <div>Rate: <strong className="text-slate-900">{item.customerRate ? `₹${Number(item.customerRate).toLocaleString()}` : 'Agreed'}</strong></div>
                </div>
              </div>

              <div className="p-3.5 bg-slate-50/60">
                <button
                  onClick={() => openAssignPanel(item)}
                  className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-2 px-4 rounded-xl text-xs transition-all shadow-2xs flex items-center justify-center gap-1.5 active:scale-95"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Assign Vehicle & Driver</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 4. SLIDE-OVER ASSIGNMENT PANEL */}
      {isSidePanelOpen && (
        <div className="fixed inset-0 z-[100] flex justify-end">
          <div 
            className="absolute inset-0 bg-slate-900/30 backdrop-blur-xs transition-opacity" 
            onClick={() => setIsSidePanelOpen(false)} 
          />
          
          <div className="relative w-full sm:max-w-xl bg-white h-full shadow-2xl flex flex-col border-l border-slate-200 animate-in slide-in-from-right duration-300">
            
            {/* Drawer Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div>
                <h3 className="font-black text-lg text-slate-900 tracking-tight">
                  Dispatch & Fleet Assignment
                </h3>
                <div className="text-xs font-medium text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                  <span className="font-bold text-slate-800">
                    {selectedIndent?.source} → {selectedIndent?.destination}
                  </span>
                  <span>•</span>
                  <span>{selectedIndent?.weight}T Cargo</span>
                </div>
              </div>
              <button 
                onClick={() => setIsSidePanelOpen(false)} 
                className="p-2 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5 custom-table-scroll">
              <form id="assignForm" onSubmit={handleSubmit} className="space-y-5">
                
                {/* Fleet Category Switcher */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Asset Sourcing Type *
                  </label>
                  <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        setFleetMode('OWN');
                        setFormData(prev => ({
                          ...prev,
                          vendorId: "",
                          fixedRate: "0",
                          ratePerTon: "0",
                          advanceAmount: "0",
                          supplierPaymentTo: "Driver"
                        }));
                      }}
                      className={`flex-1 py-2 rounded-lg transition-all flex items-center justify-center gap-1.5 ${fleetMode === 'OWN' ? "bg-white text-blue-700 shadow-2xs" : "text-slate-600 hover:text-slate-900"}`}
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      <span>🏢 Own Fleet (Company Asset)</span>
                    </button>
                    
                    <button
                      type="button"
                      onClick={() => setFleetMode('VENDOR')}
                      className={`flex-1 py-2 rounded-lg transition-all flex items-center justify-center gap-1.5 ${fleetMode === 'VENDOR' ? "bg-white text-blue-700 shadow-2xs" : "text-slate-600 hover:text-slate-900"}`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>🤝 Market Vendor Truck</span>
                    </button>
                  </div>
                </div>

                {/* If Market Vendor, select Vendor */}
                {fleetMode === 'VENDOR' && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                      Fleet Vendor Partner *
                    </label>
                    <select
                      required={fleetMode === 'VENDOR'}
                      value={formData.vendorId}
                      onChange={e => {
                        const vid = e.target.value;
                        setFormData(prev => ({ ...prev, vendorId: vid, vehicleId: "", driverId: "" }));
                      }}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-800 bg-slate-50/50 focus:outline-blue-500"
                    >
                      <option value="">— Select Fleet Vendor —</option>
                      {vendors.map(v => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.city || "Hub"}) • GST: {v.gstin || "Unregistered"}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Vehicle Selection & Proximity Sorting */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      Select Vehicle *
                    </label>
                    {isCalculatingProximity && (
                      <span className="text-[10px] text-blue-600 flex items-center gap-1">
                        <Activity className="w-3 h-3 animate-spin" /> Checking GPS distance...
                      </span>
                    )}
                  </div>

                  {pickupLocationName && vehicleProximityMap.size > 0 && (
                    <div className="mb-2 text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200 flex items-center gap-1">
                      <span>🎯 Sorted by proximity to pickup point:</span>
                      <span className="font-bold underline">{pickupLocationName}</span>
                    </div>
                  )}

                  <select
                    required
                    value={formData.vehicleId}
                    onChange={e => handleVehicleChange(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-800 bg-slate-50/50 focus:outline-blue-500"
                  >
                    <option value="">— Select Vehicle —</option>
                    {availableVehicles.map(v => {
                      const prox = vehicleProximityMap.get(v.id);
                      const badge = prox?.isNearby ? ` [Nearby: ${prox.distKm} km]` : prox?.distKm ? ` [${prox.distKm} km away]` : "";
                      return (
                        <option key={v.id} value={v.id}>
                          {v.vehicleNumber} ({v.capacity}T, {v.type || "Truck"}){badge}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* Driver Selection & WhatsApp Mode */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                    <span>Driver Allocation *</span>
                    {formData.driverId && (
                      <span className="text-emerald-700 font-bold text-[10px]">
                        ✓ WhatsApp Dispatch Ready
                      </span>
                    )}
                  </label>
                  <select
                    required
                    value={formData.driverId}
                    onChange={e => setFormData({...formData, driverId: e.target.value})}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-800 bg-slate-50/50 focus:outline-blue-500"
                  >
                    <option value="">— Select Driver —</option>
                    {availableDrivers.map(d => (
                      <option key={d.id} value={d.id}>
                        {d.name} {d.phone ? `(+91 ${d.phone})` : "(No Phone)"}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Commercials: Supplier Hire Rate (Only for Market Vendor) */}
                {fleetMode === 'VENDOR' ? (
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <DollarSign className="w-4 h-4 text-emerald-600" />
                        Vendor Carrier Cost
                      </span>
                      <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                        Market Hire
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10px] text-slate-500 font-bold block mb-1">Pricing Model</label>
                        <select
                          value={formData.bookingType}
                          onChange={e => setFormData({...formData, bookingType: e.target.value})}
                          className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 bg-white"
                        >
                          <option value="Fixed">Fixed Lumpsum (₹)</option>
                          <option value="PerTon">Per Ton Rate (₹/T)</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] text-slate-500 font-bold block mb-1">
                          {formData.bookingType === "Fixed" ? "Agreed Carrier Rate (₹)" : "Carrier Rate Per Ton (₹)"}
                        </label>
                        <input
                          required
                          type="number"
                          value={formData.bookingType === "Fixed" ? formData.fixedRate : formData.ratePerTon}
                          onChange={e => {
                            const val = e.target.value;
                            if (formData.bookingType === "Fixed") {
                              const r = parseFloat(val) || 0;
                              const adv = Math.round(r * (formData.advancePercent / 100));
                              setFormData({...formData, fixedRate: val, advanceAmount: adv.toString()});
                            } else {
                              const rpt = parseFloat(val) || 0;
                              const w = selectedIndent?.weight || 0;
                              const total = rpt * w;
                              const adv = Math.round(total * (formData.advancePercent / 100));
                              setFormData({...formData, ratePerTon: val, advanceAmount: adv.toString()});
                            }
                          }}
                          className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold font-mono text-slate-900 bg-white"
                          placeholder="e.g. 38000"
                        />
                      </div>
                    </div>

                    {/* Advance Percentage Shortcuts */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[10px] text-slate-500 font-bold">Advance Payment to Carrier:</label>
                        <div className="flex items-center gap-1">
                          {[70, 80, 90, 100].map(pct => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => applyAdvancePercent(pct)}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-all ${formData.advancePercent === pct ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-300"}`}
                            >
                              {pct}%
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <input
                          required
                          type="number"
                          value={formData.advanceAmount}
                          onChange={e => setFormData({...formData, advanceAmount: e.target.value})}
                          className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold font-mono text-slate-900 bg-white"
                          placeholder="Advance Amount"
                        />
                        <div className="border border-slate-200 bg-slate-100 rounded-xl px-3 py-2 text-[11px] font-medium text-slate-600 flex items-center justify-between">
                          <span>Balance on POD:</span>
                          <strong className="text-slate-900 font-mono">
                            ₹{Math.max(0, commercialMargin.supplierCost - (parseFloat(formData.advanceAmount) || 0)).toLocaleString('en-IN')}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] text-slate-500 font-bold block mb-1">Advance Beneficiary</label>
                      <div className="flex bg-slate-200/60 p-0.5 rounded-lg text-xs font-bold">
                        <button
                          type="button"
                          onClick={() => setFormData({...formData, supplierPaymentTo: "Vendor"})}
                          className={`flex-1 py-1 rounded-md transition-all ${formData.supplierPaymentTo === "Vendor" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"}`}
                        >
                          Vendor Bank
                        </button>
                        <button
                          type="button"
                          onClick={() => setFormData({...formData, supplierPaymentTo: "Driver"})}
                          className={`flex-1 py-1 rounded-md transition-all ${formData.supplierPaymentTo === "Driver" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"}`}
                        >
                          Direct to Driver
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Own Fleet Note */
                  <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                    <span className="font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      Internal Company Fleet Allocation
                    </span>
                    <p className="text-[11px] text-emerald-800 leading-snug">
                      Zero third-party vendor charges. Revenue from this shipment will contribute directly to company operational gross margins.
                    </p>
                  </div>
                )}

                {/* 5. LIVE COMMERCIAL MARGIN PREVIEW CARD */}
                <div className={`p-4 rounded-2xl border text-xs space-y-2.5 ${commercialMargin.isLossMaking ? 'bg-rose-50 border-rose-200 text-rose-900' : 'bg-slate-900 text-white border-slate-800'}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-bold uppercase tracking-wider text-[10px] text-slate-400">
                      Live Trip Profitability Preview
                    </span>
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${commercialMargin.isLossMaking ? 'bg-rose-200 text-rose-800' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'}`}>
                      {commercialMargin.isLossMaking ? '⚠️ Loss-Making Rate' : `+${commercialMargin.marginPct}% Margin`}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1 border-t border-white/10 text-center">
                    <div>
                      <div className="text-[10px] text-slate-400">Customer Billed</div>
                      <div className="font-mono font-bold text-xs mt-0.5">
                        ₹{commercialMargin.customerRevenue.toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Carrier Cost</div>
                      <div className="font-mono font-bold text-xs mt-0.5">
                        ₹{commercialMargin.supplierCost.toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Estimated Profit</div>
                      <div className={`font-mono font-bold text-xs mt-0.5 ${commercialMargin.isLossMaking ? 'text-rose-400' : 'text-emerald-400'}`}>
                        +₹{commercialMargin.profit.toLocaleString('en-IN')}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Initial Odometer & Start Date */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">Starting Odometer (KM)</label>
                    <input 
                      type="number" 
                      value={formData.startingKM} 
                      onChange={e => setFormData({...formData, startingKM: e.target.value})} 
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-blue-500" 
                      placeholder="e.g. 45210" 
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">Trip Dispatch Date</label>
                    <input 
                      type="date" 
                      value={formData.tripStartDate} 
                      onChange={e => setFormData({...formData, tripStartDate: e.target.value})} 
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-blue-500" 
                    />
                  </div>
                </div>

                {/* GST E-Way Bill (Optional) */}
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                    GST E-Way Bill (Optional at Dispatch)
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">12-Digit EWB No.</label>
                      <input
                        maxLength={12}
                        value={formData.ewayBillNumber}
                        onChange={e => setFormData({...formData, ewayBillNumber: e.target.value.replace(/\D/g, "")})}
                        className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold bg-white"
                        placeholder="Optional"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">Goods Value (₹)</label>
                      <input
                        type="number"
                        value={formData.ewayBillConsignmentValue}
                        onChange={e => setFormData({...formData, ewayBillConsignmentValue: e.target.value})}
                        className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold bg-white"
                        placeholder="> 50000"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">Valid Until</label>
                      <input
                        type="datetime-local"
                        value={formData.ewayBillValidUntil}
                        onChange={e => setFormData({...formData, ewayBillValidUntil: e.target.value})}
                        className="w-full border border-slate-200 rounded-lg px-2 py-1.5 text-[11px] bg-white"
                      />
                    </div>
                  </div>
                </div>

              </form>
            </div>

            {/* Drawer Footer */}
            <div className="p-5 border-t border-slate-100 bg-white flex items-center gap-3">
              <button 
                type="button" 
                onClick={() => setIsSidePanelOpen(false)}
                className="flex-1 py-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button 
                type="submit" 
                form="assignForm" 
                disabled={isSubmitting}
                className="flex-2 bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl shadow-md shadow-blue-600/20 text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {isSubmitting ? (
                  <><Activity className="w-4 h-4 animate-spin" /> Dispatching...</>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Confirm Dispatch & Create Trip</span>
                  </>
                )}
              </button>
            </div>

          </div>
        </div>
      )}

      {/* 5. POST-ASSIGNMENT WHATSAPP DISPATCH MODAL */}
      {assignedTripResult && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl text-white">
            
            {/* Header */}
            <div className="p-5 bg-gradient-to-r from-emerald-950/60 to-slate-900 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Trip Dispatched Successfully!</h3>
                  <p className="text-xs text-slate-400">Driver tracking link & dispatch card are ready</p>
                </div>
              </div>
              <button 
                onClick={() => setAssignedTripResult(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 space-y-4">
              {(() => {
                const origin = typeof window !== 'undefined' ? window.location.origin : '';
                const trackingUrl = `${origin}/driver/trip/${assignedTripResult.tripId}`;
                const driverPhone = assignedTripResult.driver?.phone || "";
                const cleanPhone = driverPhone.replace(/\D/g, '');
                const waMessage = `🚛 *LogiPulse Dispatch Confirmation*\n\nHello *${assignedTripResult.driver?.name || 'Driver'}*,\nTrip *TRP-${1000 + assignedTripResult.tripId}* has been assigned to you with Vehicle *${assignedTripResult.vehicle?.vehicleNumber}*.\n\nRoute: ${assignedTripResult.indent?.source} ➔ ${assignedTripResult.indent?.destination}\n\n📍 *Start Live GPS Tracking:*\nTap this link on your phone to broadcast live satellite GPS:\n👉 ${trackingUrl}`;

                return (
                  <>
                    <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-2 text-xs">
                      <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                        <span className="text-slate-400 font-semibold">Trip ID</span>
                        <span className="font-black text-white text-sm">TRP-{1000 + assignedTripResult.tripId}</span>
                      </div>
                      <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                        <span className="text-slate-400 font-semibold">Vehicle</span>
                        <span className="font-bold text-white">{assignedTripResult.vehicle?.vehicleNumber}</span>
                      </div>
                      <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                        <span className="text-slate-400 font-semibold">Driver</span>
                        <span className="font-bold text-emerald-400">{assignedTripResult.driver?.name} (+91 {driverPhone})</span>
                      </div>
                      <div className="flex items-center justify-between pt-0.5">
                        <span className="text-slate-400 font-semibold">Route</span>
                        <span className="font-bold text-white">{assignedTripResult.indent?.source} ➔ {assignedTripResult.indent?.destination}</span>
                      </div>
                    </div>

                    {/* Copy Link Input */}
                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 flex items-center justify-between text-xs">
                      <span className="font-mono text-slate-300 truncate max-w-[320px]">{trackingUrl}</span>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(trackingUrl);
                          setCopiedModalLink(true);
                          setTimeout(() => setCopiedModalLink(false), 2000);
                        }}
                        className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-blue-400 font-bold rounded-lg flex items-center gap-1 border border-slate-700 shrink-0"
                      >
                        {copiedModalLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedModalLink ? "Copied!" : "Copy"}
                      </button>
                    </div>

                    {/* WhatsApp Action Button */}
                    <div className="space-y-2 pt-2">
                      {cleanPhone ? (
                        <button
                          type="button"
                          disabled={sendingWaDispatch}
                          onClick={async () => {
                            setSendingWaDispatch(true);
                            setWaDispatchResult(null);
                            try {
                              const waRes: any = await notifyTripDriverWhatsApp(assignedTripResult.tripId);
                              setWaDispatchResult(
                                waRes?.success
                                  ? `✅ Dispatched directly via WhatsApp Business API (${waRes?.status || "Delivered"})`
                                  : waRes?.errorMessage || "WhatsApp dispatch failed"
                              );
                            } catch (err: any) {
                              setWaDispatchResult(err?.message || "Failed to send WhatsApp API dispatch");
                            } finally {
                              setSendingWaDispatch(false);
                            }
                          }}
                          className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-md shadow-emerald-900/30 transition flex items-center justify-center gap-2 disabled:opacity-60"
                        >
                          <MessageSquare className="w-4 h-4 fill-current" />
                          <span>
                            {sendingWaDispatch
                              ? "Sending via WhatsApp Business API..."
                              : waDispatchResult || `Send WhatsApp Dispatch to Driver (+91 ${driverPhone})`}
                          </span>
                        </button>
                      ) : null}

                      <Link
                        href="/map"
                        className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl shadow-md shadow-blue-900/30 transition flex items-center justify-center gap-2"
                      >
                        <Navigation className="w-4 h-4 text-white" />
                        <span>Track Trip on Live Fleet Map</span>
                      </Link>
                    </div>
                  </>
                );
              })()}
            </div>

          </div>
        </div>
      )}

    </div>
  );
}

export default function AssignmentPage() {
  return (
    <Suspense fallback={
      <div className="p-20 flex justify-center">
        <Activity className="animate-spin text-blue-600 w-8 h-8" />
      </div>
    }>
      <AssignmentContent />
    </Suspense>
  );
}
