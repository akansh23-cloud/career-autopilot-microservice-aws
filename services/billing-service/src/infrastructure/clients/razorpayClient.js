/* Razorpay REST client — extracted VERBATIM from legacy/monolith/server.js
   (~lines 4000–4015). Backend-trusted plan amounts; secrets from env only. */

export const PLAN_AMOUNTS = { pro: 39900, premium: 79900 }; // paise (₹399 / ₹799)
export const RZP_ID = () => process.env.RAZORPAY_KEY_ID || '';
export const RZP_SECRET = () => process.env.RAZORPAY_KEY_SECRET || '';
export const rzpConfigured = () => Boolean(RZP_ID() && RZP_SECRET());

export async function rzpCreateOrder(amount, receipt) {
  const auth = Buffer.from(`${RZP_ID()}:${RZP_SECRET()}`).toString('base64');
  const r = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
    body: JSON.stringify({ amount, currency: 'INR', receipt, payment_capture: 1 }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data?.error?.description || 'razorpay_order_failed');
  return data;
}
