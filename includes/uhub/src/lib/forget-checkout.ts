// 22.063 (Salem, 2026-12-23: "yes"): on a shared device, the next person could see the last name, email and address typed at checkout,
// because WooCommerce remembers them in this browser's session for about two days. When someone logs out, this makes WooCommerce forget
// this browser's session (bridge route /uminion/v1/forget-checkout: remembered checkout details + the WooCommerce cart) and drops the
// country / ZIP the checkout panel kept for its shipping estimate. The uHub's guest cart is left alone. Never throws: logging out goes on.
export const CHECKOUT_ADDRESS_KEY = 'uhub-checkout-address'; // same key as CheckoutPanel.tsx

export const forgetCheckoutDetails = async () => {
  try { window.localStorage.removeItem(CHECKOUT_ADDRESS_KEY); } catch { /* no storage: nothing kept */ }
  try {
    await fetch('/?rest_route=/uminion/v1/forget-checkout', { method: 'POST', credentials: 'include', headers: { Accept: 'application/json' } });
  } catch { /* WordPress unreachable: nothing more to do */ }
};
