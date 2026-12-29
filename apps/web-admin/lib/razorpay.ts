export interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayCheckoutOptions {
  keyId?: string;
  orderId: string;
  amountPaise: number;
  currency?: string;
  name?: string;
  description: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, string>;
  onSuccess: (response: RazorpaySuccessResponse) => Promise<void> | void;
  onError?: (reason: string) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, any>) => {
      open: () => void;
      on: (event: string, handler: (resp: any) => void) => void;
    };
  }
}

let scriptLoadPromise: Promise<boolean> | null = null;

export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (scriptLoadPromise) return scriptLoadPromise;

  scriptLoadPromise = new Promise((resolve) => {
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      scriptLoadPromise = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });

  return scriptLoadPromise;
}

export async function openRazorpayCheckout(opts: RazorpayCheckoutOptions): Promise<void> {
  const loaded = await loadRazorpayScript();
  if (!loaded || !window.Razorpay) {
    throw new Error('Failed to load Razorpay Checkout SDK. Check your internet connection.');
  }

  const key = opts.keyId || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || '';
  if (!key) {
    throw new Error('Razorpay Key ID is missing (NEXT_PUBLIC_RAZORPAY_KEY_ID).');
  }

  return new Promise<void>((resolve, reject) => {
    const rzp = new window.Razorpay!({
      key,
      amount: opts.amountPaise,
      currency: opts.currency || 'INR',
      name: opts.name || 'LogiPulse TMS',
      description: opts.description,
      order_id: opts.orderId,
      prefill: opts.prefill || {},
      notes: opts.notes || {},
      theme: { color: '#2563EB' },
      handler: async (response: RazorpaySuccessResponse) => {
        try {
          await opts.onSuccess(response);
          resolve();
        } catch (err: any) {
          reject(err);
        }
      },
      modal: {
        ondismiss: () => {
          resolve();
        },
      },
    });

    rzp.on('payment.failed', (resp: any) => {
      const msg = resp?.error?.description || resp?.error?.reason || 'Razorpay payment failed.';
      opts.onError?.(msg);
      reject(new Error(msg));
    });

    rzp.open();
  });
}
