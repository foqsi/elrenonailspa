import type { Metadata } from 'next';
import { GiftCardPurchase } from '@/features/giftcard';

export const metadata: Metadata = {
  title: 'eGift Cards',
  description: 'Give the gift of relaxation with an El Reno Nail Spa digital gift card.',
};

export default function GiftCardPage() {
  return <GiftCardPurchase />;
}
