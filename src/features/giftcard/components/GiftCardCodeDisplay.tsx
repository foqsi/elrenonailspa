'use client';

import { QRCodeSVG } from 'qrcode.react';

interface GiftCardCodeDisplayProps {
  code: string;
  /** A preview code must never be accepted for redemption. */
  isPreview?: boolean;
}

/** Reusable display for a paid gift card's code and its scannable QR. */
export default function GiftCardCodeDisplay({ code, isPreview = false }: GiftCardCodeDisplayProps) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-md">
      <p className="mb-4 text-sm font-semibold uppercase tracking-wider text-red-600">
        {isPreview ? 'Sample gift card code' : 'Your eGift Card'}
      </p>
      <div className="mx-auto w-fit rounded-xl border border-gray-100 bg-white p-4">
        <QRCodeSVG value={code} size={192} level="M" marginSize={0} title="Gift card QR code" />
      </div>
      <p className="mt-5 break-all font-mono text-lg font-bold tracking-wide text-gray-900">{code}</p>
      <p className="mt-3 text-sm text-gray-600">Present this QR code or give the code to salon staff.</p>
      {isPreview && (
        <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Demonstration only. This code is not saved, activated, or redeemable.
        </p>
      )}
    </div>
  );
}
