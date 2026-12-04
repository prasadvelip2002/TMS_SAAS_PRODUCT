export const getApiBaseUrl = () => {
  const configuredUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '');
  const isLocalConfigured = configuredUrl?.includes('localhost') || configuredUrl?.includes('127.0.0.1');

  if (typeof window !== 'undefined') {
    const isLocalHost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (isLocalHost) {
      return configuredUrl || 'http://127.0.0.1:5063/api';
    }
    // In production browser: prefer direct HTTPS backend URL if configured (avoids Vercel 10s proxy timeout on cold starts),
    // otherwise fall back to Next.js /api/proxy route.
    if (configuredUrl && !isLocalConfigured) {
      return configuredUrl;
    }
    return '/api/proxy';
  }
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    return (configuredUrl && !isLocalConfigured ? configuredUrl : null) || 'https://tms-saas-product.onrender.com/api';
  }
  return configuredUrl || 'http://127.0.0.1:5063/api';
};

export const getBackendOrigin = () => {
  const configuredUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '');
  const isLocalConfigured = configuredUrl?.includes('localhost') || configuredUrl?.includes('127.0.0.1');

  if (typeof window !== 'undefined') {
    const isLocalHost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (isLocalHost) {
      return (configuredUrl || 'http://127.0.0.1:5063/api').replace(/\/api$/, '');
    }
    if (configuredUrl && !isLocalConfigured) {
      return configuredUrl.replace(/\/api$/, '');
    }
    return 'https://tms-saas-product.onrender.com';
  }
  return (configuredUrl || 'https://tms-saas-product.onrender.com/api').replace(/\/api$/, '');
};

export const API_BASE_URL = getApiBaseUrl();

// Fast in-memory response cache & in-flight request deduplication
interface CacheEntry {
  data: any;
  timestamp: number;
}
const apiCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<any>>();
const CACHE_TTL_MS = 8000; // 8 seconds cache for instant tab navigation

export function clearApiCache(prefix?: string) {
  if (!prefix) {
    apiCache.clear();
    return;
  }
  for (const key of apiCache.keys()) {
    if (key.includes(prefix)) {
      apiCache.delete(key);
    }
  }
}

// Keep Render backend awake while any browser tab is open (prevents 60s cold start)
if (typeof window !== 'undefined') {
  setInterval(() => {
    try {
      fetch(`${getApiBaseUrl()}/health`, { method: 'GET', keepalive: true }).catch(() => {});
    } catch {}
  }, 4 * 60 * 1000);
}

export async function fetchApi(
  endpoint: string, 
  options: RequestInit & { forceRefresh?: boolean } = {}
) {
  const method = (options.method || 'GET').toUpperCase();
  const isGet = method === 'GET';

  // Invalidate cache on mutations (POST, PUT, DELETE, PATCH)
  if (!isGet) {
    clearApiCache();
  }

  // Check cache for GET requests
  const cacheKey = `${getApiBaseUrl()}${endpoint}`;
  if (isGet && !options.forceRefresh) {
    const cached = apiCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return cached.data;
    }

    // Deduplicate identical in-flight GET requests
    const inFlight = inFlightRequests.get(cacheKey);
    if (inFlight) {
      return inFlight;
    }
  }

  const fetchPromise = (async () => {
    const url = `${getApiBaseUrl()}${endpoint}`;
    
    const defaultHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (typeof window !== 'undefined') {
      const token = localStorage.getItem('token');
      if (token) {
        defaultHeaders['Authorization'] = `Bearer ${token}`;
      }
    }

    const config: RequestInit = {
      cache: 'no-store',
      ...options,
      headers: {
        ...defaultHeaders,
        ...options.headers,
      },
    };

    const response = await fetch(url, config);

    if (response.status === 401) {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        document.cookie = 'isLoggedIn=; path=/; max-age=0';
        window.location.href = '/login';
      }
      throw new Error('Unauthorized');
    }

    if (!response.ok) {
      let errMessage = `API error: ${response.status} ${response.statusText}`;
      try {
        const errBody = await response.text();
        if (errBody) {
          try {
            const parsed = JSON.parse(errBody);
            if (parsed?.message) errMessage = parsed.message;
            else if (parsed?.title) errMessage = parsed.title;
            else if (typeof parsed === 'string') errMessage = parsed;
          } catch {
            errMessage = errBody;
          }
        }
      } catch {}
      throw new Error(errMessage);
    }

    if (response.status === 204) {
      return null;
    }

    const json = await response.json();

    // Cache successful GET results
    if (isGet) {
      apiCache.set(cacheKey, { data: json, timestamp: Date.now() });
    }

    return json;
  })();

  if (isGet && !options.forceRefresh) {
    inFlightRequests.set(cacheKey, fetchPromise);
    try {
      return await fetchPromise;
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  }

  return await fetchPromise;
}

// -- INDENTS --
export const getIndents = () => fetchApi('/Indents');
export const getIndent = (id: number) => fetchApi(`/Indents/${id}`);
export const createIndent = (data: any) => fetchApi('/Indents', {
  method: 'POST',
  body: JSON.stringify(data),
});

// -- TRIPS --
export const getTrips = () => fetchApi('/Trips');
export const getTrip = (id: number) => fetchApi(`/Trips/${id}`);
export const assignTrip = (data: any) => fetchApi('/Trips/Assign', {
  method: 'POST',
  body: JSON.stringify(data),
});
export const updateTripStatus = (id: number, status: string) => fetchApi(`/Trips/${id}/Status`, {
  method: 'POST',
  body: JSON.stringify({ status }),
});

// -- PAYMENTS --
export const getPayments = () => fetchApi('/Payments');
export const postPayment = (data: any) => fetchApi('/Payments', {
  method: 'POST',
  body: JSON.stringify(data),
});

// -- APPROVALS --
export const getPendingCharges = () => fetchApi('/ManagerApprovals/PendingCharges');
export const approveCharge = (id: number) => fetchApi(`/ManagerApprovals/ApproveCharge/${id}`, { method: 'POST' });
export const rejectCharge = (id: number) => fetchApi(`/ManagerApprovals/RejectCharge/${id}`, { method: 'POST' });

// -- MASTER DATA --
export const getCustomers = () => fetchApi('/Customers');
export const getVendors = () => fetchApi('/Vendors');
export const getVehicles = () => fetchApi('/Vehicles');
export const getDrivers = () => fetchApi('/Drivers');

// -- CUSTOMER RATE CONTRACTS --
export const getCustomerRateContracts = (params?: { customerId?: number, source?: string, destination?: string, vehicleType?: string, status?: string }) => {
  const q = new URLSearchParams();
  if (params?.customerId) q.append('customerId', params.customerId.toString());
  if (params?.source) q.append('source', params.source);
  if (params?.destination) q.append('destination', params.destination);
  if (params?.vehicleType) q.append('vehicleType', params.vehicleType);
  if (params?.status) q.append('status', params.status);
  const qs = q.toString();
  return fetchApi(`/CustomerRateContracts${qs ? `?${qs}` : ''}`);
};
export const getCustomerRates = (customerId: number) => fetchApi(`/CustomerRateContracts/Customer/${customerId}`);
export const bulkSyncCustomerRates = (customerId: number, data: { contractDuration?: string, effectiveFrom?: string, effectiveTo?: string, rates: any[] }) => fetchApi(`/CustomerRateContracts/BulkSync/${customerId}`, {
  method: 'POST',
  body: JSON.stringify(data),
});
export const bulkImportRates = (items: any[]) => fetchApi('/CustomerRateContracts/Bulk', {
  method: 'POST',
  body: JSON.stringify(items),
});
export const deleteCustomerRate = (id: number) => fetchApi(`/CustomerRateContracts/${id}`, {
  method: 'DELETE',
});

// -- WHATSAPP INTEGRATION --
export const getWhatsAppStatus = () => fetchApi('/WhatsApp/status');
export const getWhatsAppLogs = (limit = 50) => fetchApi(`/WhatsApp/logs?limit=${limit}`);
export const sendWhatsAppMessage = (data: {
  phoneNumber: string;
  recipientName?: string;
  templateName?: string;
  message: string;
  relatedTripId?: number;
}) => fetchApi('/WhatsApp/send', {
  method: 'POST',
  body: JSON.stringify(data),
});
export const notifyTripDriverWhatsApp = (tripId: number) => fetchApi(`/WhatsApp/trip/${tripId}/notify-driver`, {
  method: 'POST',
});
export const getWhatsAppShareLink = (phone: string, message: string) => fetchApi(`/WhatsApp/share-link?phone=${encodeURIComponent(phone)}&message=${encodeURIComponent(message)}`);

// -- E-WAY BILL & GST E-INVOICE --
export const getEwayBills = (branchId?: number) => {
  const qs = branchId && branchId > 0 ? `?branchId=${branchId}` : '';
  return fetchApi(`/Trips/eway-bills${qs}`);
};
export const updateTripEwayBill = (tripId: number, data: {
  ewayBillNumber?: string;
  ewayBillGeneratedAt?: string;
  ewayBillValidUntil?: string;
  ewayBillConsignmentValue?: number;
  ewayBillDocumentNo?: string;
  ewayBillIrn?: string;
  ewayBillDistanceKm?: number;
  ewayBillPartBStatus?: string;
  vehicleNumber?: string;
  reason?: string;
  place?: string;
  ewayBillPdfUrl?: string;
}) => fetchApi(`/Trips/${tripId}/eway-bill`, {
  method: 'PUT',
  body: JSON.stringify(data),
});
export const extendTripEwayBill = (tripId: number, data: {
  validUntil: string;
  reason?: string;
  place?: string;
  remainingDistanceKm?: number;
  vehicleNumber?: string;
}) => fetchApi(`/Trips/${tripId}/eway-bill/extend`, {
  method: 'POST',
  body: JSON.stringify(data),
});
export const uploadTripDocument = async (file: File, tripId: number, documentType = 'EWayBill') => {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('entityType', 'Trip');
  formData.append('entityId', String(tripId));
  formData.append('documentType', documentType);
  const headers: Record<string, string> = {};
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('token');
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch(`${getApiBaseUrl()}/Documents/Upload`, {
    method: 'POST',
    headers,
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `Upload failed: ${res.status}`);
  }
  return res.json();
};
export const generateInvoiceEInvoice = (invoiceId: number, data?: {
  irnNumber?: string;
  ackNumber?: string;
  ackDate?: string;
}) => fetchApi(`/Finance/invoices/${invoiceId}/einvoice`, {
  method: 'POST',
  body: JSON.stringify(data || {}),
});

export const reportTripBreakdownTransfer = (tripId: number, data: {
  mode: 'SwapSameTrip' | 'CreateRescueLeg';
  breakdownLocation: string;
  breakdownReason: string;
  breakdownOdometerKm?: number;
  markOldVehicleMaintenance?: boolean;
  rescueVendorId?: number | null;
  rescueVehicleId: number;
  rescueDriverId: number;
  rescueFreightCharges?: number;
  rescueAdvanceAmount?: number;
  originalVendorProRataFreight?: number;
  transshipmentCharges?: number;
  extendEwbValidUntil?: string;
}) => fetchApi(`/Trips/${tripId}/breakdown-transfer`, {
  method: 'POST',
  body: JSON.stringify(data),
});

export const getRazorpayConfig = () => fetchApi('/Razorpay/config');

export const createRazorpaySubscriptionOrder = (planId: number) =>
  fetchApi('/Razorpay/subscriptions/create-order', {
    method: 'POST',
    body: JSON.stringify({ planId }),
  });

export const verifyRazorpaySubscriptionPayment = (data: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}) =>
  fetchApi('/Razorpay/subscriptions/verify', {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const createRazorpayInvoiceOrder = (invoiceId: number) =>
  fetchApi(`/Razorpay/invoices/${invoiceId}/create-order`, {
    method: 'POST',
  });

export const verifyRazorpayInvoicePayment = (
  invoiceId: number,
  data: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }
) =>
  fetchApi(`/Razorpay/invoices/${invoiceId}/verify`, {
    method: 'POST',
    body: JSON.stringify(data),
  });

