"use client";

import { useEffect, useState, useMemo } from "react";
import { fetchApi, getCustomerRates } from "@/lib/api";
import { ProtoTable, Td } from "@/components/PrototypeUI";
import { 
  Search, 
  Grid, 
  List, 
  Plus, 
  FileText, 
  X, 
  Activity, 
  MapPin, 
  Trash2, 
  Sparkles, 
  CheckCircle2, 
  ArrowRight,
  Truck,
  Send,
  Building2,
  DollarSign,
  Scale,
  Calendar,
  Clock,
  UserPlus,
  AlertCircle
} from "lucide-react";
import { formatTime12H } from "@/lib/utils";
import Link from "next/link";
import { toast } from "sonner";

interface Indent {
  id: number;
  customerId: number;
  customer?: { name: string; gstin: string };
  source: string;
  destination: string;
  material: string;
  weight: number;
  vehicleType: string;
  loadingDate: string;
  loadingTime?: string;
  status: string;
  destinationsJson?: string;
  warehouseLocation?: string;
  customerRate?: number;
  pricingModel?: string;
  trip?: any;
}

const DEFAULT_FORM = {
  id: 0,
  customerId: "",
  source: "",
  destination: "",
  material: "",
  weight: "",
  vehicleType: "",
  loadingDate: new Date().toISOString().split('T')[0],
  loadingTime: "10:00",
  status: "New",
  customerRate: "",
  ratePerTon: "",
  spotPricingType: "Fixed", // Fixed or PerTon
  pricingModel: "CaseToCase", // CaseToCase or AnnualContract
  warehouseLocation: "",
  extraDrops: [] as string[]
};

const DEFAULT_NEW_CUSTOMER = {
  name: "",
  contactPerson: "",
  phone: "",
  email: "",
  city: "",
  gstin: "",
  customerType: "Spot" // Spot or Contract
};

export default function IndentsPage() {
  const [indents, setIndents] = useState<Indent[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formData, setFormData] = useState(DEFAULT_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  // Inline Quick Add Customer Modal
  const [isAddCustomerOpen, setIsAddCustomerOpen] = useState(false);
  const [newCustomerData, setNewCustomerData] = useState(DEFAULT_NEW_CUSTOMER);
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);

  // Customer Type filter: 'Contract' | 'Spot' | 'All'
  const [customerTypeFilter, setCustomerTypeFilter] = useState<'Contract' | 'Spot' | 'All'>('Contract');

  // Annual Contract state for active customer
  const [customerContractRates, setCustomerContractRates] = useState<any[]>([]);
  const [isContractLoading, setIsContractLoading] = useState(false);
  const [isCustomSource, setIsCustomSource] = useState(false);
  const [isCustomDestination, setIsCustomDestination] = useState(false);
  const [contractRateBadge, setContractRateBadge] = useState<string | null>(null);

  // Geocoding hints
  const [sourceGeoHint, setSourceGeoHint] = useState<{ displayName: string; pincode?: string; lat?: number; lng?: number } | null>(null);
  const [destGeoHint, setDestGeoHint] = useState<{ displayName: string; pincode?: string; lat?: number; lng?: number } | null>(null);
  const [isResolvingSource, setIsResolvingSource] = useState(false);
  const [isResolvingDest, setIsResolvingDest] = useState(false);

  // Geocode source
  useEffect(() => {
    const query = formData.source?.trim();
    if (query && query.length >= 3 && query !== "__custom__") {
      setIsResolvingSource(true);
      const timer = setTimeout(() => {
        fetchApi(`/Locations/geocode?query=${encodeURIComponent(query)}`)
          .then((res: any) => {
            if (res && res.success) {
              const pin = res.pincode || (res.displayName?.match(/\b[1-9][0-9]{5}\b/) || [])[0];
              const short = (res.displayName || query).split(',').slice(0, 3).join(',').trim();
              setSourceGeoHint({
                displayName: short,
                pincode: pin,
                lat: res.latitude,
                lng: res.longitude
              });
            } else {
              setSourceGeoHint(null);
            }
          })
          .catch(() => setSourceGeoHint(null))
          .finally(() => setIsResolvingSource(false));
      }, 400);
      return () => clearTimeout(timer);
    } else {
      setSourceGeoHint(null);
      setIsResolvingSource(false);
    }
  }, [formData.source]);

  // Geocode destination
  useEffect(() => {
    const query = formData.destination?.trim();
    if (query && query.length >= 3 && query !== "__custom__") {
      setIsResolvingDest(true);
      const timer = setTimeout(() => {
        fetchApi(`/Locations/geocode?query=${encodeURIComponent(query)}`)
          .then((res: any) => {
            if (res && res.success) {
              const pin = res.pincode || (res.displayName?.match(/\b[1-9][0-9]{5}\b/) || [])[0];
              const short = (res.displayName || query).split(',').slice(0, 3).join(',').trim();
              setDestGeoHint({
                displayName: short,
                pincode: pin,
                lat: res.latitude,
                lng: res.longitude
              });
            } else {
              setDestGeoHint(null);
            }
          })
          .catch(() => setDestGeoHint(null))
          .finally(() => setIsResolvingDest(false));
      }, 400);
      return () => clearTimeout(timer);
    } else {
      setDestGeoHint(null);
      setIsResolvingDest(false);
    }
  }, [formData.destination]);

  const loadData = async () => {
    try {
      const [indData, custData, tripsData] = await Promise.all([
        fetchApi("/Indents"),
        fetchApi("/Customers"),
        fetchApi("/Trips")
      ]);
      
      const tripsByIndent = (tripsData || []).reduce((acc: any, trip: any) => {
        acc[trip.indentId] = trip;
        return acc;
      }, {});

      setIndents((indData || []).map((i: any) => {
        i.trip = tripsByIndent[i.id];
        return i;
      }));
      setCustomers(custData || []);
    } catch (error) {
      console.error("Failed to fetch indents data:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Filtered Indents Calculation
  const filteredIndents = useMemo(() => {
    return indents.filter((ind) => {
      // 1. Status Filter
      if (statusFilter !== "ALL") {
        const isAssigned = ind.trip || ind.status === "Assigned" || ind.status === "InTransit" || ind.status === "Completed" || ind.status === "Delivered";
        const isRfq = ind.status === "RFQ_Sent" || ind.status === "QuotationReceived" || ind.status === "Supplier_Shortlisted";

        if (statusFilter === "UNASSIGNED" && isAssigned) return false;
        if (statusFilter === "RFQ" && !isRfq) return false;
        if (statusFilter === "ASSIGNED" && (!isAssigned || ind.status === "Completed" || ind.status === "Delivered")) return false;
        if (statusFilter === "COMPLETED" && !(ind.status === "Completed" || ind.status === "Delivered" || ind.trip?.status === "Delivered" || ind.trip?.status === "Completed")) return false;
      }

      // 2. Search query filter
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        `ind-${1000 + ind.id}`.toLowerCase().includes(q) ||
        ind.id.toString().includes(q) ||
        ind.customer?.name?.toLowerCase().includes(q) ||
        ind.source?.toLowerCase().includes(q) ||
        ind.destination?.toLowerCase().includes(q) ||
        ind.warehouseLocation?.toLowerCase().includes(q) ||
        ind.material?.toLowerCase().includes(q) ||
        ind.vehicleType?.toLowerCase().includes(q) ||
        ind.status?.toLowerCase().includes(q)
      );
    });
  }, [indents, statusFilter, searchQuery]);

  // Indent Status Counts for Filter Tabs
  const statusCounts = useMemo(() => {
    const unassigned = indents.filter(i => !i.trip && i.status !== "Assigned" && i.status !== "Completed" && i.status !== "Delivered").length;
    const rfq = indents.filter(i => ["RFQ_Sent", "QuotationReceived", "Supplier_Shortlisted"].includes(i.status)).length;
    const assigned = indents.filter(i => (i.trip || i.status === "Assigned") && i.status !== "Completed" && i.status !== "Delivered").length;
    const completed = indents.filter(i => i.status === "Completed" || i.status === "Delivered" || i.trip?.status === "Delivered" || i.trip?.status === "Completed").length;
    return { all: indents.length, unassigned, rfq, assigned, completed };
  }, [indents]);

  // Handle Customer Selection
  const handleCustomerSelect = async (selectedId: string) => {
    setFormData(prev => ({
      ...prev,
      customerId: selectedId,
      source: "",
      destination: "",
      customerRate: ""
    }));
    setCustomerContractRates([]);
    setIsCustomSource(false);
    setIsCustomDestination(false);
    setContractRateBadge(null);

    if (!selectedId) return;

    const cust = customers.find(c => c.id.toString() === selectedId);
    if (!cust) return;

    const isContract = cust.customerType === "Contract" || (cust.rateContract && cust.rateContract !== "Draft");
    setFormData(prev => ({ 
      ...prev, 
      pricingModel: isContract ? "AnnualContract" : "CaseToCase" 
    }));

    setIsContractLoading(true);
    try {
      const rates = await getCustomerRates(parseInt(selectedId));
      if (rates && rates.length > 0) {
        setCustomerContractRates(rates);
        setFormData(prev => ({ ...prev, pricingModel: "AnnualContract" }));

        // Check unique sources
        const uniqueSrcs: string[] = Array.from(new Set(rates.map((r: any) => String(r.source))));
        if (uniqueSrcs.length === 1) {
          const onlySrc: string = uniqueSrcs[0];
          const destsForSrc: string[] = Array.from(new Set(rates.filter((r: any) => r.source === onlySrc).map((r: any) => String(r.destination))));
          
          let nextDest: string = "";
          let nextVeh: string = formData.vehicleType;
          let nextRate: string = "";

          if (destsForSrc.length === 1) {
            nextDest = destsForSrc[0];
            const matchingRates = rates.filter((r: any) => r.source === onlySrc && r.destination === nextDest);
            if (matchingRates.length === 1) {
              nextVeh = matchingRates[0].vehicleType || nextVeh;
              nextRate = matchingRates[0].rate.toString();
              setContractRateBadge(`₹${Number(matchingRates[0].rate).toLocaleString()} (${matchingRates[0].vehicleType})`);
            }
          }

          setFormData(prev => ({
            ...prev,
            source: onlySrc,
            destination: nextDest,
            vehicleType: nextVeh,
            customerRate: nextRate || prev.customerRate
          }));
        }
      }
    } catch (err) {
      console.error("Failed to load customer rates:", err);
    } finally {
      setIsContractLoading(false);
    }
  };

  // Handle Source Selection
  const handleSourceSelect = (srcVal: string) => {
    if (srcVal === "__custom__") {
      setIsCustomSource(true);
      setFormData(prev => ({ ...prev, source: "", destination: "", customerRate: "" }));
      setContractRateBadge(null);
      return;
    }

    const destsForSrc = Array.from(new Set(customerContractRates.filter(r => r.source.toLowerCase() === srcVal.toLowerCase()).map(r => r.destination)));
    let nextDest = "";
    let nextVeh = formData.vehicleType;
    let nextRate = "";

    if (destsForSrc.length === 1) {
      nextDest = destsForSrc[0];
      const match = customerContractRates.find(r => 
        r.source.toLowerCase() === srcVal.toLowerCase() && 
        r.destination.toLowerCase() === nextDest.toLowerCase()
      );
      if (match) {
        nextVeh = match.vehicleType || nextVeh;
        nextRate = match.rate.toString();
        setContractRateBadge(`₹${Number(match.rate).toLocaleString()} (${match.vehicleType})`);
      }
    }

    setFormData(prev => ({
      ...prev,
      source: srcVal,
      destination: nextDest,
      vehicleType: nextVeh,
      customerRate: nextRate || prev.customerRate
    }));
  };

  // Handle Destination Selection
  const handleDestSelect = (destVal: string) => {
    if (destVal === "__custom__") {
      setIsCustomDestination(true);
      setFormData(prev => ({ ...prev, destination: "", customerRate: "" }));
      setContractRateBadge(null);
      return;
    }

    let nextVeh = formData.vehicleType;
    let nextRate = "";
    let badge: string | null = null;

    const match = customerContractRates.find(r => 
      r.source.toLowerCase() === (formData.source || "").toLowerCase() &&
      r.destination.toLowerCase() === destVal.toLowerCase()
    );

    if (match) {
      nextVeh = match.vehicleType || nextVeh;
      nextRate = match.rate.toString();
      badge = `₹${Number(match.rate).toLocaleString()} (${match.vehicleType})`;
    }

    setContractRateBadge(badge);
    setFormData(prev => ({
      ...prev,
      destination: destVal,
      vehicleType: nextVeh,
      customerRate: nextRate || prev.customerRate
    }));
  };

  // Handle Vehicle Type Selection
  const handleVehicleTypeSelect = (vehVal: string) => {
    let nextRate = formData.customerRate;
    let badge = contractRateBadge;

    if (customerContractRates.length > 0 && formData.source && formData.destination) {
      const match = customerContractRates.find(r => 
        r.source.toLowerCase() === formData.source.toLowerCase() &&
        r.destination.toLowerCase() === formData.destination.toLowerCase() &&
        (r.vehicleType?.toLowerCase() === vehVal.toLowerCase() ||
         vehVal.toLowerCase().includes((r.vehicleType || "").toLowerCase()) ||
         (r.vehicleType || "").toLowerCase().includes(vehVal.toLowerCase()))
      );

      if (match) {
        nextRate = match.rate.toString();
        badge = `₹${Number(match.rate).toLocaleString()} (${match.vehicleType})`;
      }
    }

    setContractRateBadge(badge);
    setFormData(prev => ({
      ...prev,
      vehicleType: vehVal,
      customerRate: nextRate
    }));
  };

  // Multi-Drop Handlers
  const handleAddExtraDrop = () => {
    setFormData(prev => ({
      ...prev,
      extraDrops: [...prev.extraDrops, ""]
    }));
  };

  const handleUpdateExtraDrop = (index: number, value: string) => {
    setFormData(prev => {
      const updated = [...prev.extraDrops];
      updated[index] = value;
      return { ...prev, extraDrops: updated };
    });
  };

  const handleRemoveExtraDrop = (index: number) => {
    setFormData(prev => ({
      ...prev,
      extraDrops: prev.extraDrops.filter((_, i) => i !== index)
    }));
  };

  // Quick Customer Creation
  const handleSaveQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomerData.name.trim()) return;

    setIsSavingCustomer(true);
    try {
      const saved = await fetchApi("/Customers", {
        method: "POST",
        body: JSON.stringify(newCustomerData)
      });
      toast.success(`Customer ${newCustomerData.name} created successfully!`);
      
      // Reload customers and select the newly created customer
      const updatedCustList = await fetchApi("/Customers");
      setCustomers(updatedCustList || []);
      
      const newCustId = saved?.id || updatedCustList?.find((c: any) => c.name === newCustomerData.name)?.id;
      if (newCustId) {
        handleCustomerSelect(newCustId.toString());
      }
      setIsAddCustomerOpen(false);
      setNewCustomerData(DEFAULT_NEW_CUSTOMER);
    } catch (err: any) {
      toast.error(err?.message || "Failed to create customer");
    } finally {
      setIsSavingCustomer(false);
    }
  };

  // Submit Indent Form
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      // Calculate final rate
      let finalCustomerRate: number | null = null;
      if (formData.pricingModel === "AnnualContract") {
        finalCustomerRate = formData.customerRate ? parseFloat(formData.customerRate) : null;
      } else {
        if (formData.spotPricingType === "PerTon") {
          const w = parseFloat(formData.weight) || 0;
          const rpt = parseFloat(formData.ratePerTon) || 0;
          finalCustomerRate = w * rpt;
        } else {
          finalCustomerRate = formData.customerRate ? parseFloat(formData.customerRate) : null;
        }
      }

      // Compile destination array including intermediate drops
      const destinationsList = [
        ...formData.extraDrops.filter(d => d.trim().length > 0),
        formData.destination
      ];

      const payload = {
        ...formData,
        customerId: parseInt(formData.customerId),
        weight: parseFloat(formData.weight),
        loadingDate: new Date(formData.loadingDate).toISOString(),
        loadingTime: formData.loadingTime,
        destinationsJson: JSON.stringify(destinationsList),
        customerRate: finalCustomerRate,
        pricingModel: formData.pricingModel,
        warehouseLocation: formData.warehouseLocation
      };

      if (formData.id > 0) {
        await fetchApi(`/Indents/${formData.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        toast.success(`Indent IND-${1000 + formData.id} updated!`);
      } else {
        await fetchApi("/Indents", {
          method: "POST",
          body: JSON.stringify({ ...payload, id: undefined }),
        });
        toast.success("New indent created successfully!");
      }
      setFormData(DEFAULT_FORM);
      setCustomerContractRates([]);
      setContractRateBadge(null);
      setIsFormOpen(false);
      loadData();
    } catch (error) {
      console.error(error);
      toast.error("Failed to save indent. Please verify all required fields.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEdit = async (ind: Indent) => {
    let parsedDrops: string[] = [];
    if (ind.destinationsJson) {
      try {
        const arr = JSON.parse(ind.destinationsJson);
        if (Array.isArray(arr) && arr.length > 1) {
          parsedDrops = arr.slice(0, arr.length - 1);
        }
      } catch {}
    }

    setFormData({
      id: ind.id,
      customerId: ind.customerId?.toString() || "",
      source: ind.source || "",
      destination: ind.destination || "",
      material: ind.material || "",
      weight: ind.weight?.toString() || "",
      vehicleType: ind.vehicleType || "",
      loadingDate: ind.loadingDate ? ind.loadingDate.split('T')[0] : "",
      loadingTime: ind.loadingTime || "10:00",
      status: ind.status || "New",
      customerRate: (ind as any).customerRate?.toString() || "",
      ratePerTon: "",
      spotPricingType: "Fixed",
      pricingModel: (ind as any).pricingModel || "CaseToCase",
      warehouseLocation: ind.warehouseLocation || "",
      extraDrops: parsedDrops
    });

    setCustomerContractRates([]);
    setIsCustomSource(false);
    setIsCustomDestination(false);
    setContractRateBadge(null);

    if (ind.customerId) {
      const cust = customers.find(c => c.id === ind.customerId);
      if (cust) {
        setCustomerTypeFilter(cust.customerType === "Contract" ? "Contract" : "Spot");
      }
      try {
        const rates = await getCustomerRates(ind.customerId);
        if (rates && rates.length > 0) {
          setCustomerContractRates(rates);
          const hasSrc = rates.some((r: any) => r.source.toLowerCase() === (ind.source || "").toLowerCase());
          const hasDest = rates.some((r: any) => r.destination.toLowerCase() === (ind.destination || "").toLowerCase());
          if (!hasSrc && ind.source) setIsCustomSource(true);
          if (!hasDest && ind.destination) setIsCustomDestination(true);

          const match = rates.find((r: any) => 
            r.source.toLowerCase() === (ind.source || "").toLowerCase() &&
            r.destination.toLowerCase() === (ind.destination || "").toLowerCase() &&
            r.vehicleType?.toLowerCase() === (ind.vehicleType || "").toLowerCase()
          );
          if (match) {
            setContractRateBadge(`₹${Number(match.rate).toLocaleString()} (${match.vehicleType})`);
          }
        }
      } catch (err) {
        console.error("Failed to load rates for edit:", err);
      }
    }

    setIsFormOpen(true);
  };

  const handleDelete = async (id: number) => {
    if (!confirm(`Are you sure you want to delete indent IND-${1000 + id}?`)) return;
    try {
      await fetchApi(`/Indents/${id}`, { method: "DELETE" });
      toast.success(`Indent IND-${1000 + id} deleted.`);
      loadData();
    } catch (error) {
      toast.error("Failed to delete indent");
    }
  };

  const getStatusBadge = (indentOrStatus: any) => {
    const indent = typeof indentOrStatus === 'object' && indentOrStatus !== null ? indentOrStatus : { status: indentOrStatus };
    const status = indent.status;
    const trip = indent.trip;

    if (trip) {
      if (trip.status === "Delivered" || trip.status === "Completed" || status === "Completed") {
        return <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 rounded-lg text-[11px] font-bold border border-emerald-200">Completed</span>;
      }
      if (trip.status === "Started" || trip.status === "InTransit" || status === "InTransit") {
        return <span className="px-2.5 py-1 bg-blue-50 text-blue-700 rounded-lg text-[11px] font-bold border border-blue-200 flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse"/> In Transit</span>;
      }
      if (trip.vehicleId && trip.driverId) {
        return <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-lg text-[11px] font-bold border border-indigo-200">Fleet Assigned</span>;
      }
      return <span className="px-2.5 py-1 bg-amber-50 text-amber-800 rounded-lg text-[11px] font-bold border border-amber-200">Awaiting Fleet</span>;
    }

    if (status === "Completed" || status === "Delivered") {
      return <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 rounded-lg text-[11px] font-bold border border-emerald-200">Completed</span>;
    }
    if (status === "Started" || status === "InTransit") {
      return <span className="px-2.5 py-1 bg-blue-50 text-blue-700 rounded-lg text-[11px] font-bold border border-blue-200 flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse"/> In Transit</span>;
    }
    if (status === "Assigned") {
      return <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-lg text-[11px] font-bold border border-indigo-200">Assigned</span>;
    }
    if (status === "RFQ_Sent" || status === "Supplier_Shortlisted") {
      return <span className="px-2.5 py-1 bg-sky-50 text-sky-700 rounded-lg text-[11px] font-bold border border-sky-200">RFQ Sourcing</span>;
    }
    if (status === "SQ_Generated" || status === "PO_Received") {
      return <span className="px-2.5 py-1 bg-violet-50 text-violet-700 rounded-lg text-[11px] font-bold border border-violet-200">Sales Ready</span>;
    }
    return <span className="px-2.5 py-1 bg-amber-50 text-amber-700 rounded-lg text-[11px] font-bold border border-amber-200">Unassigned</span>;
  };

  const selectedCustomer = customers.find(c => c.id.toString() === formData.customerId);
  const filteredCustomersByType = customers.filter(c => {
    if (customerTypeFilter === 'Contract') return c.customerType === 'Contract';
    if (customerTypeFilter === 'Spot') return c.customerType !== 'Contract';
    return true;
  });
  const contractSources: string[] = Array.from(new Set(customerContractRates.map((r: any) => String(r.source))));
  const contractDestinations: string[] = formData.source
    ? Array.from(new Set(customerContractRates.filter((r: any) => r.source.toLowerCase() === formData.source.toLowerCase()).map((r: any) => String(r.destination))))
    : Array.from(new Set(customerContractRates.map((r: any) => String(r.destination))));
  const routeContractedRates = formData.source && formData.destination
    ? customerContractRates.filter((r: any) => 
        r.source.toLowerCase() === formData.source.toLowerCase() && 
        r.destination.toLowerCase() === formData.destination.toLowerCase()
      )
    : [];

  return (
    <div className="max-w-[1600px] mx-auto pb-12 space-y-6 animate-in fade-in duration-200">
      
      {/* 1. HEADER & PRIMARY ACTIONS */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">Indent & Load Operations</h1>
          </div>
          <p className="text-xs sm:text-sm font-medium text-slate-500">
            Create freight indents, match contract lane pricing, broadcast RFQs, and dispatch fleet.
          </p>
        </div>
        
        <button 
          onClick={() => { setFormData(DEFAULT_FORM); setIsFormOpen(true); }}
          className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 sm:px-5 py-2.5 rounded-xl shadow-md shadow-blue-600/20 transition-all flex items-center justify-center gap-2 text-sm active:scale-95 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>+ Create New Indent</span>
        </button>
      </div>

      {/* 2. OPERATIONAL STATUS CHIPS & SEARCH TOOLBAR */}
      <div className="space-y-3">
        {/* Quick Filter Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide text-xs font-bold">
          <button
            onClick={() => setStatusFilter("ALL")}
            className={`px-3.5 py-2 rounded-xl transition-all shrink-0 border ${statusFilter === "ALL" ? "bg-slate-900 text-white border-slate-900 shadow-sm" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}
          >
            All Indents ({statusCounts.all})
          </button>
          
          <button
            onClick={() => setStatusFilter("UNASSIGNED")}
            className={`px-3.5 py-2 rounded-xl transition-all shrink-0 border flex items-center gap-1.5 ${statusFilter === "UNASSIGNED" ? "bg-amber-600 text-white border-amber-600 shadow-sm" : "bg-white text-amber-700 border-amber-200 hover:bg-amber-50"}`}
          >
            {statusCounts.unassigned > 0 && <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />}
            <span>Needs Truck ({statusCounts.unassigned})</span>
          </button>

          <button
            onClick={() => setStatusFilter("RFQ")}
            className={`px-3.5 py-2 rounded-xl transition-all shrink-0 border ${statusFilter === "RFQ" ? "bg-blue-600 text-white border-blue-600 shadow-sm" : "bg-white text-blue-700 border-blue-200 hover:bg-blue-50"}`}
          >
            RFQ Sourcing ({statusCounts.rfq})
          </button>

          <button
            onClick={() => setStatusFilter("ASSIGNED")}
            className={`px-3.5 py-2 rounded-xl transition-all shrink-0 border ${statusFilter === "ASSIGNED" ? "bg-indigo-600 text-white border-indigo-600 shadow-sm" : "bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50"}`}
          >
            Fleet Assigned ({statusCounts.assigned})
          </button>

          <button
            onClick={() => setStatusFilter("COMPLETED")}
            className={`px-3.5 py-2 rounded-xl transition-all shrink-0 border ${statusFilter === "COMPLETED" ? "bg-emerald-600 text-white border-emerald-600 shadow-sm" : "bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50"}`}
          >
            Completed ({statusCounts.completed})
          </button>
        </div>

        {/* Search Bar & View Mode Toggle */}
        <div className="bg-white rounded-2xl shadow-xs border border-slate-200/90 p-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center px-3 sm:px-4 gap-3 flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input 
              type="text" 
              placeholder="Quick search by Indent ID, customer, origin, destination, vehicle..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-transparent border-none focus:outline-none text-xs sm:text-sm text-slate-800 font-medium placeholder:text-slate-400 py-1.5"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery("")}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-full hover:bg-slate-100 transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5 px-2 justify-end shrink-0">
            <button 
              onClick={() => setViewMode('grid')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs transition-all ${viewMode === 'grid' ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              <Grid className="w-3.5 h-3.5" /> Grid
            </button>
            <button 
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs transition-all ${viewMode === 'table' ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              <List className="w-3.5 h-3.5" /> Table
            </button>
          </div>
        </div>
      </div>

      {/* 3. MAIN INDENT CARDS / TABLE CONTENT */}
      {isLoading ? (
        <div className="flex justify-center p-20 bg-white rounded-2xl border border-slate-200">
          <Activity className="animate-spin text-blue-600 w-8 h-8" />
        </div>
      ) : filteredIndents.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-16 flex flex-col items-center justify-center text-center">
           <div className="w-14 h-14 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mb-4">
             <FileText className="w-7 h-7" />
           </div>
           <h3 className="text-base font-bold text-slate-900 mb-1">
             {searchQuery ? "No matching indents found" : "No Indents In This Category"}
           </h3>
           <p className="text-slate-500 text-xs mb-6 max-w-sm">
             {searchQuery 
               ? `No indents matched "${searchQuery}". Try a different search keyword.` 
               : "There are currently no load indents in this operational category."}
           </p>
           {searchQuery ? (
             <button
               onClick={() => setSearchQuery("")}
               className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-4 py-2 rounded-xl transition-all"
             >
               Clear Search Filter
             </button>
           ) : (
             <button 
               onClick={() => { setFormData(DEFAULT_FORM); setIsFormOpen(true); }}
               className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-5 py-2.5 rounded-xl shadow-md shadow-blue-600/20 text-xs flex items-center gap-2"
             >
               <Plus className="w-4 h-4" />
               + Create Load Indent
             </button>
           )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 gap-5">
          {filteredIndents.map((ind) => {
            const isAssigned = ind.trip || ind.status === "Assigned" || ind.status === "InTransit" || ind.status === "Completed" || ind.status === "Delivered";
            
            return (
              <div 
                key={ind.id} 
                className="bg-white rounded-2xl p-0 shadow-xs border border-slate-200 hover:border-blue-300 hover:shadow-md transition-all flex flex-col overflow-hidden group"
              >
                {/* Card Header */}
                <div className="bg-slate-50/90 p-4 border-b border-slate-100 flex justify-between items-center">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-xs">
                      #{ind.id}
                    </div>
                    <div>
                      <div className="font-mono font-black text-slate-900 text-xs sm:text-sm">IND-{1000 + ind.id}</div>
                      <div className="text-[11px] text-slate-500 font-semibold line-clamp-1">{ind.customer?.name || `Customer #${ind.customerId}`}</div>
                    </div>
                  </div>
                  {getStatusBadge(ind)}
                </div>
                
                {/* Route Journey Visual */}
                <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/30 relative">
                  <div className="relative pl-5 space-y-2.5 text-xs">
                    {/* Vertical Connecting Line */}
                    <div className="absolute left-[6px] top-[8px] bottom-[8px] w-[1.5px] border-l-2 border-dashed border-slate-300 pointer-events-none" />

                    {/* Origin */}
                    <div className="relative flex items-center gap-2 min-w-0">
                      <div className="absolute -left-5 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 border-blue-600 bg-white z-10 flex items-center justify-center" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider leading-none">Origin</div>
                        <div className="font-bold text-slate-800 text-xs truncate mt-0.5" title={ind.source}>
                          {ind.source}
                        </div>
                      </div>
                    </div>

                    {/* Warehouse Hub */}
                    {ind.warehouseLocation && (
                      <div className="relative flex items-center gap-1.5 min-w-0 py-0.5">
                        <div className="absolute -left-5 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 border-amber-500 bg-amber-100 z-10" />
                        <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md truncate">
                          Transit via {ind.warehouseLocation}
                        </span>
                      </div>
                    )}

                    {/* Destination */}
                    <div className="relative flex items-center gap-2 min-w-0">
                      <div className="absolute -left-5 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 border-emerald-600 bg-emerald-500 z-10" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider leading-none">Destination</div>
                        <div className="font-bold text-slate-800 text-xs truncate mt-0.5" title={ind.destination}>
                          {ind.destination}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                
                {/* Details Grid */}
                <div className="px-5 py-3.5 bg-white flex-1 grid grid-cols-2 gap-y-3 gap-x-2 text-xs">
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">Material & Weight</div>
                    <div className="font-bold text-slate-800 truncate">{ind.material} • {ind.weight}T</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">Vehicle Required</div>
                    <div className="font-bold text-slate-800 truncate">{ind.vehicleType}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">Pickup Date</div>
                    <div className="font-semibold text-slate-700">
                      {new Date(ind.loadingDate).toLocaleDateString()} {ind.loadingTime ? `@ ${formatTime12H(ind.loadingTime)}` : ''}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">Customer Rate</div>
                    <div className="font-black text-slate-900">
                      {(ind as any).customerRate ? `₹${Number((ind as any).customerRate).toLocaleString('en-IN')}` : 'Spot Quoted'}
                    </div>
                  </div>
                </div>
                
                {/* High-Impact Action Bar */}
                <div className="p-3 bg-slate-50/80 border-t border-slate-100 flex items-center gap-2 flex-wrap">
                  {!isAssigned ? (
                    <>
                      <Link
                        href={`/trips/assignment?indentId=${ind.id}`}
                        className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-1.5 px-3 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-1.5 active:scale-95"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>Assign Fleet</span>
                      </Link>

                      <Link
                        href={`/trips/procurement?indentId=${ind.id}`}
                        className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 py-1.5 px-2.5 rounded-xl text-xs font-bold transition-all shadow-2xs flex items-center justify-center gap-1"
                        title="Broadcast RFQ to vendors"
                      >
                        <Send className="w-3 h-3 text-blue-600" />
                        <span className="hidden sm:inline">RFQ</span>
                      </Link>
                    </>
                  ) : (
                    <Link
                      href={ind.trip ? `/trips/${ind.trip.id}/tracking` : `/map`}
                      className="flex-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 py-1.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5"
                    >
                      <Activity className="w-3.5 h-3.5" />
                      <span>Track Trip</span>
                    </Link>
                  )}

                  <button
                    onClick={() => handleEdit(ind)}
                    className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200 rounded-lg transition-colors text-xs font-bold"
                    title="Edit Indent"
                  >
                    Edit
                  </button>

                  <button 
                    onClick={() => handleDelete(ind.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                    title="Delete Indent"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Table View */
        <div className="bg-white rounded-2xl shadow-xs border border-slate-200/90 overflow-hidden">
          <ProtoTable headers={["INDENT #", "CUSTOMER", "ROUTE", "VEHICLE REQ.", "CUSTOMER RATE", "PICKUP SCHEDULE", "STATUS", "ACTIONS"]}>
            {filteredIndents.map((ind) => {
              const isAssigned = ind.trip || ind.status === "Assigned" || ind.status === "InTransit" || ind.status === "Completed" || ind.status === "Delivered";

              return (
                <tr key={ind.id} className="hover:bg-slate-50/80 transition-colors">
                  <Td className="font-mono font-bold text-xs text-slate-900">
                    IND-{1000 + ind.id}
                  </Td>
                  <Td className="font-semibold text-slate-800">
                    {ind.customer?.name || `Customer #${ind.customerId}`}
                  </Td>
                  <Td className="text-xs">
                    {ind.warehouseLocation ? (
                      <div className="flex items-center gap-1 font-medium text-slate-700">
                        <span>{ind.source}</span>
                        <span className="text-slate-300">→</span>
                        <span className="font-bold text-amber-700 bg-amber-50 px-1 rounded border border-amber-200 text-[10px]">
                          {ind.warehouseLocation}
                        </span>
                        <span className="text-slate-300">→</span>
                        <span>{ind.destination}</span>
                      </div>
                    ) : (
                      <span>{ind.source} → {ind.destination}</span>
                    )}
                  </Td>
                  <Td className="text-xs text-slate-700 font-medium">
                    {ind.vehicleType} ({ind.weight}T)
                  </Td>
                  <Td className="text-xs font-black text-slate-900">
                    {(ind as any).customerRate ? `₹${Number((ind as any).customerRate).toLocaleString('en-IN')}` : 'Spot Quoted'}
                  </Td>
                  <Td className="text-xs text-slate-600 whitespace-nowrap">
                    {new Date(ind.loadingDate).toLocaleDateString()}
                    {ind.loadingTime && <span className="text-blue-600 font-bold ml-1">@{formatTime12H(ind.loadingTime)}</span>}
                  </Td>
                  <Td>{getStatusBadge(ind)}</Td>
                  <Td>
                    <div className="flex items-center gap-2">
                      {!isAssigned ? (
                        <Link
                          href={`/trips/assignment?indentId=${ind.id}`}
                          className="bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold px-2.5 py-1 rounded-lg transition-all"
                        >
                          Assign
                        </Link>
                      ) : (
                        <Link
                          href={ind.trip ? `/trips/${ind.trip.id}/tracking` : `/map`}
                          className="text-blue-600 hover:underline text-[11px] font-bold"
                        >
                          Track
                        </Link>
                      )}
                      <button 
                        onClick={() => handleEdit(ind)} 
                        className="text-slate-500 hover:text-slate-800 text-[11px] font-semibold"
                      >
                        Edit
                      </button>
                      <button 
                        onClick={() => handleDelete(ind.id)}
                        className="text-slate-400 hover:text-rose-600 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </Td>
                </tr>
              );
            })}
          </ProtoTable>
        </div>
      )}

      {/* 4. SLIDE-OVER CREATE/EDIT FORM */}
      {isFormOpen && (
        <div className="fixed inset-0 z-[100] flex justify-end">
          <div 
            className="absolute inset-0 bg-slate-900/30 backdrop-blur-xs transition-opacity" 
            onClick={() => setIsFormOpen(false)} 
          />
          
          <div className="relative w-full sm:max-w-xl bg-white h-full shadow-2xl flex flex-col border-l border-slate-200 animate-in slide-in-from-right duration-300">
             
             {/* Header */}
             <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
               <div>
                 <h3 className="font-black text-lg text-slate-900 tracking-tight">
                   {formData.id > 0 ? "Edit Load Indent" : "Create Freight Indent"}
                 </h3>
                 <p className="text-xs font-medium text-slate-500 mt-0.5">
                   {formData.id > 0 ? `Updating IND-${1000 + formData.id}` : "Commercial load specifications & pickup schedule"}
                 </p>
               </div>
               <button 
                 onClick={() => setIsFormOpen(false)} 
                 className="p-2 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-200 transition-colors"
               >
                 <X className="w-5 h-5" />
               </button>
             </div>
             
             {/* Form Body */}
             <div className="flex-1 overflow-y-auto p-6 space-y-5 custom-table-scroll">
               <form id="indentForm" onSubmit={handleSubmit} className="space-y-5">
                  
                  {/* Customer Selection & Quick Add */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                        Customer Account *
                      </label>
                      <button
                        type="button"
                        onClick={() => setIsAddCustomerOpen(true)}
                        className="text-blue-600 hover:text-blue-700 text-xs font-bold flex items-center gap-1 hover:underline"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>+ New Customer</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs">
                      <button
                        type="button"
                        onClick={() => setCustomerTypeFilter("Contract")}
                        className={`flex-1 py-1 rounded-md font-bold transition-all ${customerTypeFilter === "Contract" ? "bg-white text-blue-700 shadow-2xs" : "text-slate-600"}`}
                      >
                        Contract Shippers
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomerTypeFilter("Spot")}
                        className={`flex-1 py-1 rounded-md font-bold transition-all ${customerTypeFilter === "Spot" ? "bg-white text-blue-700 shadow-2xs" : "text-slate-600"}`}
                      >
                        Spot Customers
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomerTypeFilter("All")}
                        className={`flex-1 py-1 rounded-md font-bold transition-all ${customerTypeFilter === "All" ? "bg-white text-blue-700 shadow-2xs" : "text-slate-600"}`}
                      >
                        All ({customers.length})
                      </button>
                    </div>

                    <select 
                      required 
                      value={formData.customerId} 
                      onChange={e => handleCustomerSelect(e.target.value)} 
                      className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-xs sm:text-sm bg-slate-50/50 font-bold text-slate-800 outline-none focus:border-blue-500 focus:bg-white transition-all"
                    >
                      <option value="">— Select Customer —</option>
                      {filteredCustomersByType.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name} {c.code ? `(${c.code})` : ""} {c.customerType === "Contract" ? "★ [Contract]" : ""}
                        </option>
                      ))}
                    </select>

                    {selectedCustomer && customerContractRates.length > 0 && (
                      <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-xl text-xs flex items-center justify-between text-blue-900">
                        <span className="font-semibold flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          Contract Active: {customerContractRates.length} agreed lane rates available
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Route: Origin & Destination */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Origin */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Origin / Source *</label>
                      {contractSources.length > 0 && !isCustomSource ? (
                        <select 
                          required 
                          value={formData.source} 
                          onChange={e => handleSourceSelect(e.target.value)} 
                          className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-slate-50/50 text-slate-800 focus:outline-blue-500"
                        >
                          <option value="">Select Contract Source</option>
                          {contractSources.map(s => <option key={s} value={s}>{s}</option>)}
                          <option value="__custom__">✏️ Custom Other Location...</option>
                        </select>
                      ) : (
                        <input 
                          required 
                          value={formData.source} 
                          onChange={e => setFormData({...formData, source: e.target.value})} 
                          className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:outline-blue-500" 
                          placeholder="City or 6-digit PIN (e.g. Bangalore or 560058)" 
                        />
                      )}
                      {sourceGeoHint && (
                        <div className="mt-1 text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-1 rounded border border-emerald-200 flex items-center justify-between">
                          <span className="truncate">🎯 {sourceGeoHint.displayName}</span>
                          {sourceGeoHint.pincode && <span className="font-bold font-mono">PIN {sourceGeoHint.pincode}</span>}
                        </div>
                      )}
                    </div>

                    {/* Destination */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Destination *</label>
                      {contractDestinations.length > 0 && !isCustomDestination ? (
                        <select 
                          required 
                          value={formData.destination} 
                          onChange={e => handleDestSelect(e.target.value)} 
                          className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-slate-50/50 text-slate-800 focus:outline-blue-500"
                        >
                          <option value="">Select Contract Destination</option>
                          {contractDestinations.map(d => <option key={d} value={d}>{d}</option>)}
                          <option value="__custom__">✏️ Custom Other Destination...</option>
                        </select>
                      ) : (
                        <input 
                          required 
                          value={formData.destination} 
                          onChange={e => setFormData({...formData, destination: e.target.value})} 
                          className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:outline-blue-500" 
                          placeholder="Delivery City or PIN (e.g. Mumbai or 400099)" 
                        />
                      )}
                      {destGeoHint && (
                        <div className="mt-1 text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-1 rounded border border-emerald-200 flex items-center justify-between">
                          <span className="truncate">🏁 {destGeoHint.displayName}</span>
                          {destGeoHint.pincode && <span className="font-bold font-mono">PIN {destGeoHint.pincode}</span>}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Multi-Drop Stops (Optional) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                        Intermediate Multi-Drop Locations
                      </label>
                      <button
                        type="button"
                        onClick={handleAddExtraDrop}
                        className="text-[11px] font-bold text-blue-600 hover:underline flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" /> Add Drop Point
                      </button>
                    </div>

                    {formData.extraDrops.map((drop, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-slate-400 w-12">Drop #{idx + 1}:</span>
                        <input
                          type="text"
                          value={drop}
                          onChange={(e) => handleUpdateExtraDrop(idx, e.target.value)}
                          placeholder={`Enter drop point #${idx + 1} (e.g. Pune Hub)`}
                          className="flex-1 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800 focus:outline-blue-500"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveExtraDrop(idx)}
                          className="p-1 text-slate-400 hover:text-rose-600"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Material & Weight */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Material / Commodity *</label>
                      <input 
                        required 
                        value={formData.material} 
                        onChange={e => setFormData({...formData, material: e.target.value})} 
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:outline-blue-500" 
                        placeholder="e.g. Auto Spare Parts, FMCG Goods" 
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Weight (Metric Tons) *</label>
                      <input 
                        required 
                        type="number" 
                        step="0.1" 
                        value={formData.weight} 
                        onChange={e => setFormData({...formData, weight: e.target.value})} 
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-800 focus:outline-blue-500" 
                        placeholder="e.g. 21.5" 
                      />
                    </div>
                  </div>

                  {/* Vehicle Type Required */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider">Required Truck Body & Size *</label>
                      {contractRateBadge && (
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          Contract Matched
                        </span>
                      )}
                    </div>
                    <select 
                      required 
                      value={formData.vehicleType} 
                      onChange={e => handleVehicleTypeSelect(e.target.value)} 
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-800 bg-slate-50/50 focus:outline-blue-500"
                    >
                      <option value="">— Select Vehicle Type —</option>
                      {routeContractedRates.length > 0 && (
                        <optgroup label="⭐ Agreed Contract Rates for this Lane">
                          {routeContractedRates.map((r: any) => (
                            <option key={r.id} value={r.vehicleType}>
                              {r.vehicleType} — Agreed Rate: ₹{Number(r.rate).toLocaleString()}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <optgroup label="Standard Trucks">
                        <option value="32 ft Multi-Axle">32 ft Multi-Axle (20-25T)</option>
                        <option value="32 ft Single-Axle">32 ft Single-Axle (7-9T)</option>
                        <option value="24 ft Open Body">24 ft Open Body (12-15T)</option>
                        <option value="22 ft Container">22 ft Container (9-10T)</option>
                        <option value="20 ft Container">20 ft Container (7-8T)</option>
                        <option value="19 ft Open Body">19 ft Open Body (7T)</option>
                        <option value="17 ft Open Body">17 ft Open Body (5T)</option>
                        <option value="14 ft Open Body">14 ft Open Body (4T)</option>
                        <option value="40 ft High-Bed Trailer">40 ft High-Bed Trailer (30-35T)</option>
                      </optgroup>
                    </select>
                  </div>

                  {/* Pickup Schedule & Hub */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Loading Date *</label>
                      <input 
                        required 
                        type="date" 
                        value={formData.loadingDate} 
                        onChange={e => setFormData({...formData, loadingDate: e.target.value})} 
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:outline-blue-500" 
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Pickup Time</label>
                      <input 
                        type="time" 
                        value={formData.loadingTime} 
                        onChange={e => setFormData({...formData, loadingTime: e.target.value})} 
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:outline-blue-500" 
                      />
                    </div>
                  </div>

                  {/* Intermediate Warehouse / Transshipment Hub */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                      Transshipment Hub / Cross-Dock (Optional)
                    </label>
                    <input 
                      value={formData.warehouseLocation} 
                      onChange={e => setFormData({...formData, warehouseLocation: e.target.value})} 
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:outline-blue-500" 
                      placeholder="e.g. Bhiwandi Central Depot (Leg 1 Hub)" 
                    />
                  </div>

                  {/* Smart Commercial Pricing Calculator */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <DollarSign className="w-4 h-4 text-emerald-600" />
                        Commercial Customer Billing Rate
                      </span>
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        {formData.pricingModel === "AnnualContract" ? "Contract Lane Rate" : "Spot Quoted"}
                      </span>
                    </div>

                    {formData.pricingModel === "AnnualContract" ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-600 font-medium">Agreed Freight Charge (₹):</span>
                          {contractRateBadge && (
                            <span className="text-emerald-700 font-bold text-[11px]">
                              {contractRateBadge}
                            </span>
                          )}
                        </div>
                        <input 
                          type="number" 
                          step="0.01" 
                          value={formData.customerRate} 
                          onChange={e => setFormData({...formData, customerRate: e.target.value})} 
                          className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-black font-mono text-slate-900 bg-white focus:outline-blue-500" 
                          placeholder="Enter agreed customer freight rate" 
                        />
                      </div>
                    ) : (
                      /* Spot Customer Calculator */
                      <div className="space-y-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setFormData({...formData, spotPricingType: "Fixed"})}
                            className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition-all ${formData.spotPricingType === "Fixed" ? "bg-white text-slate-900 border-slate-300 shadow-2xs" : "bg-transparent text-slate-500 border-transparent"}`}
                          >
                            Fixed Lumpsum (₹)
                          </button>
                          <button
                            type="button"
                            onClick={() => setFormData({...formData, spotPricingType: "PerTon"})}
                            className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition-all ${formData.spotPricingType === "PerTon" ? "bg-white text-slate-900 border-slate-300 shadow-2xs" : "bg-transparent text-slate-500 border-transparent"}`}
                          >
                            Rate Per Ton (₹/Ton)
                          </button>
                        </div>

                        {formData.spotPricingType === "Fixed" ? (
                          <div>
                            <input 
                              type="number" 
                              value={formData.customerRate} 
                              onChange={e => setFormData({...formData, customerRate: e.target.value})} 
                              className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-black font-mono text-slate-900 bg-white focus:outline-blue-500" 
                              placeholder="Total spot quoted amount (e.g. 45000)" 
                            />
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="text-[10px] text-slate-500 font-bold block mb-1">Rate per Ton (₹):</label>
                              <input 
                                type="number" 
                                value={formData.ratePerTon} 
                                onChange={e => {
                                  const rpt = e.target.value;
                                  const w = parseFloat(formData.weight) || 0;
                                  const total = w * (parseFloat(rpt) || 0);
                                  setFormData({...formData, ratePerTon: rpt, customerRate: total.toString()});
                                }} 
                                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold font-mono text-slate-900 bg-white focus:outline-blue-500" 
                                placeholder="₹ / Ton" 
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-slate-500 font-bold block mb-1">Calculated Total:</label>
                              <div className="border border-slate-200 bg-slate-100 rounded-xl px-3 py-2 text-xs font-black font-mono text-slate-900">
                                ₹{formData.customerRate ? Number(formData.customerRate).toLocaleString('en-IN') : '0'}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

               </form>
             </div>
             
             {/* Footer */}
             <div className="p-5 border-t border-slate-100 bg-white flex items-center gap-3">
               <button 
                 type="button" 
                 onClick={() => setIsFormOpen(false)}
                 className="flex-1 py-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 transition-all"
               >
                 Cancel
               </button>
               <button 
                 type="submit" 
                 form="indentForm" 
                 disabled={isSubmitting}
                 className="flex-2 bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl shadow-md shadow-blue-600/20 transition-all flex items-center justify-center text-xs disabled:opacity-50"
               >
                 {isSubmitting ? (
                   <><Activity className="w-4 h-4 mr-1.5 animate-spin" /> Saving Indent...</>
                 ) : (
                   formData.id > 0 ? "Update Indent" : "Save & Open for Fleet"
                 )}
               </button>
             </div>
          </div>
        </div>
      )}

      {/* 5. QUICK ADD CUSTOMER MODAL */}
      {isAddCustomerOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl w-full max-w-md border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-blue-600" />
                <h3 className="font-bold text-base text-slate-900">Add New Customer</h3>
              </div>
              <button 
                onClick={() => setIsAddCustomerOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveQuickCustomer} className="p-5 space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">Company / Customer Name *</label>
                <input 
                  required 
                  value={newCustomerData.name} 
                  onChange={e => setNewCustomerData({...newCustomerData, name: e.target.value})} 
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-blue-500" 
                  placeholder="e.g. Tata Motors Ltd" 
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">Contact Person</label>
                  <input 
                    value={newCustomerData.contactPerson} 
                    onChange={e => setNewCustomerData({...newCustomerData, contactPerson: e.target.value})} 
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-blue-500" 
                    placeholder="e.g. Rajesh Kumar" 
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">Phone Number</label>
                  <input 
                    value={newCustomerData.phone} 
                    onChange={e => setNewCustomerData({...newCustomerData, phone: e.target.value})} 
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-blue-500" 
                    placeholder="e.g. 9876543210" 
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">GSTIN</label>
                  <input 
                    value={newCustomerData.gstin} 
                    onChange={e => setNewCustomerData({...newCustomerData, gstin: e.target.value})} 
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-blue-500 uppercase" 
                    placeholder="29AAAAA0000A1Z5" 
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">Billing City</label>
                  <input 
                    value={newCustomerData.city} 
                    onChange={e => setNewCustomerData({...newCustomerData, city: e.target.value})} 
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-blue-500" 
                    placeholder="e.g. Bangalore" 
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">Customer Account Type</label>
                <select 
                  value={newCustomerData.customerType} 
                  onChange={e => setNewCustomerData({...newCustomerData, customerType: e.target.value})} 
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:outline-blue-500"
                >
                  <option value="Spot">Spot Customer (Case to Case)</option>
                  <option value="Contract">Contract Customer (Annual Agreement)</option>
                </select>
              </div>

              <div className="pt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddCustomerOpen(false)}
                  className="flex-1 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingCustomer}
                  className="flex-1 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs disabled:opacity-50"
                >
                  {isSavingCustomer ? "Saving..." : "Create & Select"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
