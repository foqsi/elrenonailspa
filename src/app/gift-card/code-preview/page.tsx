import type { Metadata } from 'next';
import GiftCardCodeDisplay from '@/features/giftcard/components/GiftCardCodeDisplay';
import { generateGiftCardCode } from '@/features/giftcard/giftCardCodes';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Gift Card Code Preview',
  robots: { index: false, follow: false },
};

/** A non-redeemable demonstration. Real codes are issued after verified payment. */
export default function GiftCardCodePreviewPage() {
  const sampleCode = generateGiftCardCode();
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-16">
      <div className="mx-auto max-w-md">
        <h1 className="mb-3 text-center text-3xl font-bold text-red-600">eGift Card Code Preview</h1>
        <p className="mb-8 text-center text-gray-600">See how your gift card codes and QR codes will look.</p>
        <GiftCardCodeDisplay code={sampleCode} isPreview />
      </div>
    </main>
  );
}
