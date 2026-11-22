import Link from 'next/link';

export const metadata = { title: 'Gift Card Order Received | El Reno Nail Spa' };

export default function GiftCardSuccessPage() {
  return (
    <main className="min-h-[65vh] bg-slate-50 px-4 py-20">
      <section className="mx-auto max-w-xl rounded-2xl bg-white p-8 text-center shadow-md md:p-12">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-green-100 text-3xl text-green-700" aria-hidden="true">✓</div>
        <h1 className="mb-4 text-3xl font-bold text-red-600">Thank You for Your Purchase!</h1>
        <p className="mb-5 text-gray-700">Your payment has been submitted. We&apos;re confirming your order and preparing your eGift Card.</p>
        <p className="mb-8 text-sm text-gray-600">Please keep your Stripe payment receipt. Your gift card will be delivered by email once fulfillment is enabled. If you need assistance, contact El Reno Nail Spa.</p>
        <Link href="/" className="inline-block rounded-lg bg-red-600 px-6 py-3 font-semibold text-white hover:bg-red-700">Return Home</Link>
      </section>
    </main>
  );
}
