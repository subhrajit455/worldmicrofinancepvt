const RAZORPAY_CHECKOUT_URL =
  'https://checkout.razorpay.com/v1/checkout.js';

let loadPromise = null;

export function loadRazorpay() {
  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(
      `script[src="${RAZORPAY_CHECKOUT_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(window.Razorpay));
      existing.addEventListener('error', () =>
        reject(new Error('Razorpay Checkout script failed to load'))
      );
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_CHECKOUT_URL;
    script.async = true;
    script.onload = () => resolve(window.Razorpay);
    script.onerror = () =>
      reject(new Error('Razorpay Checkout script failed to load'));
    document.head.appendChild(script);
  });

  return loadPromise;
}
