'use client';

import { useState, type FormEvent } from 'react';

const amounts = [25, 50, 75, 100, 150];
const formatMoney = (amount: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);

export default function GiftCardPurchase() {
  const [amount, setAmount] = useState(50);
  const [custom, setCustom] = useState('');
  const [isCustom, setIsCustom] = useState(false);
  const [recipientName, setRecipientName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [senderName, setSenderName] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [message, setMessage] = useState('');
  const [showNotice, setShowNotice] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const selectedAmount = isCustom ? Number(custom) : amount;
  const validAmount = Number.isFinite(selectedAmount) && selectedAmount >= 10 && selectedAmount <= 500;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validAmount || isSubmitting) return;
    setIsSubmitting(true);
    setCheckoutError('');
    try {
      const response = await fetch('/api/gift-card/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: selectedAmount, recipientName, recipientEmail, purchaserName: senderName, purchaserEmail: senderEmail, message }),
      });
      const data = await response.json();
      if (!response.ok || !data.url) throw new Error(data.error || 'Unable to start checkout.');
      window.location.assign(data.url);
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : 'Unable to start checkout.');
      setIsSubmitting(false);
    }
  }

  const inputClass = 'w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-800 outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100';
  const labelClass = 'mb-2 block text-sm font-semibold text-gray-700';

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-14 md:py-20">
      <div className="mx-auto max-w-6xl">
        <div className="mb-12 text-center">
          <p className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-red-600">A little something special</p>
          <h1 className="mb-4 text-3xl font-bold text-red-600 md:text-4xl">eGift Cards</h1>
          <p className="mx-auto max-w-2xl text-gray-600">Treat someone to a relaxing experience at El Reno Nail Spa. Choose an amount, add a personal message, and get ready to make their day.</p>
        </div>

        <div className="grid gap-8 lg:grid-cols-5 lg:items-start">
          <form onSubmit={handleSubmit} className="space-y-8 rounded-2xl bg-white p-6 shadow-md md:p-9 lg:col-span-3">
            <section>
              <h2 className="mb-2 text-xl font-bold text-gray-900">1. Choose an amount</h2>
              <p className="mb-5 text-sm text-gray-500">Select a gift card value or enter your own.</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {amounts.map((value) => (
                  <button key={value} type="button" aria-pressed={!isCustom && amount === value} onClick={() => { setAmount(value); setIsCustom(false); setShowNotice(false); }} className={`rounded-xl border-2 px-3 py-4 font-bold transition ${!isCustom && amount === value ? 'border-red-600 bg-red-50 text-red-600' : 'border-gray-200 text-gray-700 hover:border-red-300'}`}>{formatMoney(value)}</button>
                ))}
                <button type="button" aria-pressed={isCustom} onClick={() => { setIsCustom(true); setShowNotice(false); }} className={`rounded-xl border-2 px-3 py-4 font-bold transition ${isCustom ? 'border-red-600 bg-red-50 text-red-600' : 'border-gray-200 text-gray-700 hover:border-red-300'}`}>Custom</button>
              </div>
              {isCustom && <div className="mt-4"><label htmlFor="customAmount" className={labelClass}>Custom amount ($10–$500)</label><input id="customAmount" className={inputClass} type="number" min="10" max="500" step="0.01" placeholder="Enter amount" value={custom} onChange={(e) => { setCustom(e.target.value); setShowNotice(false); }} required />{custom !== '' && !validAmount && <p className="mt-2 text-sm text-red-600">Enter an amount between $10 and $500.</p>}</div>}
            </section>

            <section className="border-t border-gray-100 pt-7">
              <h2 className="mb-5 text-xl font-bold text-gray-900">2. Recipient details</h2>
              <div className="grid gap-5 sm:grid-cols-2">
                <div><label htmlFor="recipientName" className={labelClass}>Recipient name</label><input id="recipientName" className={inputClass} value={recipientName} onChange={(e) => setRecipientName(e.target.value)} placeholder="Their name" maxLength={100} required /></div>
                <div><label htmlFor="recipientEmail" className={labelClass}>Recipient email</label><input id="recipientEmail" className={inputClass} type="email" value={recipientEmail} onChange={(e) => setRecipientEmail(e.target.value)} placeholder="their@email.com" maxLength={254} required /></div>
              </div>
            </section>

            <section className="border-t border-gray-100 pt-7">
              <h2 className="mb-5 text-xl font-bold text-gray-900">3. Your details</h2>
              <div className="grid gap-5 sm:grid-cols-2">
                <div><label htmlFor="senderName" className={labelClass}>Your name</label><input id="senderName" className={inputClass} value={senderName} onChange={(e) => setSenderName(e.target.value)} placeholder="Your name" maxLength={100} required /></div>
                <div><label htmlFor="senderEmail" className={labelClass}>Your email</label><input id="senderEmail" className={inputClass} type="email" value={senderEmail} onChange={(e) => setSenderEmail(e.target.value)} placeholder="you@email.com" maxLength={254} required /></div>
              </div>
            </section>

            <section className="border-t border-gray-100 pt-7">
              <h2 className="mb-2 text-xl font-bold text-gray-900">4. Add a personal message</h2>
              <p className="mb-4 text-sm text-gray-500">Optional — make your gift a little more personal.</p>
              <label htmlFor="giftMessage" className={labelClass}>Gift message</label>
              <textarea id="giftMessage" className={`${inputClass} min-h-28 resize-y`} maxLength={250} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Enjoy a little time for yourself!" />
              <p className="mt-1 text-right text-xs text-gray-400">{message.length}/250</p>
            </section>

            {checkoutError && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{checkoutError}</div>}
            {showNotice && <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your gift card details are ready. Secure checkout is not connected yet, so no payment has been taken and no gift card has been issued.</div>}
            <button type="submit" disabled={!validAmount || isSubmitting} className="w-full rounded-lg bg-red-600 px-6 py-4 text-lg font-bold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50">{isSubmitting ? "Redirecting to secure checkout..." : "Continue to Checkout"}</button>
            <p className="text-center text-xs text-gray-500">Payments are processed securely by Stripe. Gift card delivery is not enabled yet during testing.</p>
          </form>

          <aside className="space-y-6 lg:sticky lg:top-32 lg:col-span-2">
            <div className="overflow-hidden rounded-2xl bg-white shadow-md">
              <div className="bg-gradient-to-br from-red-700 via-red-600 to-rose-400 px-7 py-10 text-white">
                <p className="text-sm font-semibold uppercase tracking-[0.18em] text-red-100">El Reno Nail Spa</p>
                <h2 className="mt-6 text-3xl font-bold">A Gift For You</h2>
                <p className="mt-2 text-sm text-red-50">Relax. Refresh. Enjoy.</p>
                <p className="mt-10 text-4xl font-bold">{validAmount ? formatMoney(selectedAmount) : '—'}</p>
                <p className="mt-2 text-sm text-red-100">Digital Gift Card</p>
              </div>
              <div className="space-y-3 p-6 text-sm">
                <h3 className="text-lg font-bold text-gray-900">Gift card preview</h3>
                <p className="text-gray-600"><span className="font-semibold text-gray-800">To:</span> {recipientName.trim() || 'Your recipient'}</p>
                <p className="text-gray-600"><span className="font-semibold text-gray-800">From:</span> {senderName.trim() || 'Your name'}</p>
                {message.trim() && <p className="whitespace-pre-wrap break-words italic text-gray-600">“{message.trim()}”</p>}
              </div>
            </div>
            <div className="rounded-2xl bg-white p-6 shadow-md">
              <h3 className="mb-4 text-lg font-bold text-gray-900">Order Summary</h3>
              <div className="flex justify-between gap-3 text-sm text-gray-600"><span>eGift Card</span><span className="font-semibold text-gray-900">{validAmount ? formatMoney(selectedAmount) : '—'}</span></div>
              <div className="mt-5 flex justify-between border-t border-gray-200 pt-4 text-lg font-bold text-gray-900"><span>Total</span><span className="text-red-600">{validAmount ? formatMoney(selectedAmount) : '—'}</span></div>
              <p className="mt-4 text-xs leading-5 text-gray-500">Gift card delivery will be enabled after payment verification is connected.</p>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
