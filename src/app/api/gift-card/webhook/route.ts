
import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import supabaseAdmin from '@/lib/supabaseAdmin';
import { generateGiftCardCode } from '@/features/giftcard/giftCardCodes';
import { sendGiftCardEmail } from '@/features/giftcard/sendGiftCardEmail';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_SECRET_KEY;
  const signingSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!secret || !signingSecret) {
    return NextResponse.json(
      { error: 'Webhook not configured' },
      { status: 500 }
    );
  }

  const signature = request.headers.get('stripe-signature');

  if (!signature) {
    return NextResponse.json(
      { error: 'Missing signature' },
      { status: 400 }
    );
  }

  const stripe = new Stripe(secret);
  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(
      await request.text(),
      signature,
      signingSecret
    );
  } catch {
    return NextResponse.json(
      { error: 'Invalid signature' },
      { status: 400 }
    );
  }

  if (
    ![
      'checkout.session.completed',
      'checkout.session.async_payment_succeeded',
    ].includes(event.type)
  ) {
    return NextResponse.json({ received: true });
  }

  let orderId: string;

  // Verify the payment and fulfill the gift card.
  try {
    const eventSession = event.data.object as Stripe.Checkout.Session;

    const session = await stripe.checkout.sessions.retrieve(
      eventSession.id
    );

    if (
      session.mode !== 'payment' ||
      session.payment_status !== 'paid' ||
      session.currency?.toLowerCase() !== 'usd'
    ) {
      return NextResponse.json({
        received: true,
        fulfilled: false,
      });
    }

    const sessionOrderId = session.metadata?.gift_card_order_id;
    const salonId = process.env.GIFT_CARD_SALON_ID;

    if (
      !sessionOrderId ||
      !salonId ||
      session.metadata?.salon_id !== salonId ||
      session.client_reference_id !== sessionOrderId
    ) {
      throw new Error('Session order identity mismatch');
    }

    orderId = sessionOrderId;

    const { data: order, error: orderError } = await supabaseAdmin
      .from('gift_card_orders')
      .select(
        'id, salon_id, amount, payment_reference, payment_status'
      )
      .eq('id', orderId)
      .single();

    if (orderError || !order) {
      throw orderError || new Error('Order missing');
    }

    if (
      order.salon_id !== salonId ||
      order.payment_reference !== session.id ||
      Math.round(Number(order.amount) * 100) !==
        session.amount_total
    ) {
      throw new Error('Paid amount or reference mismatch');
    }

    let fulfilled = false;

    // Atomic fulfillment prevents duplicate gift cards.
    for (let attempt = 0; attempt < 5; attempt++) {
      const { error } = await supabaseAdmin.rpc(
        'fulfill_paid_gift_card',
        {
          p_order_id: orderId,
          p_payment_reference: session.id,
          p_code: generateGiftCardCode(),
        }
      );

      if (!error) {
        fulfilled = true;
        break;
      }

      if (
        error.code === '23505' &&
        error.message.includes('gift_cards_code_key')
      ) {
        continue;
      }

      throw error;
    }

    if (!fulfilled) {
      throw new Error('Unable to allocate unique gift card code');
    }
  } catch (error) {
    console.error('Gift card fulfillment failed:', error);

    return NextResponse.json(
      { error: 'Fulfillment failed' },
      { status: 500 }
    );
  }

  // Email delivery is separate from payment fulfillment.
  // A failed email must not undo a successfully paid gift card.
  try {
    await sendGiftCardEmail(orderId);

    return NextResponse.json({
      received: true,
      fulfilled: true,
      emailProcessed: true,
    });
  } catch (error) {
    console.error('Gift card email processing failed:', error);

    return NextResponse.json({
      received: true,
      fulfilled: true,
      emailProcessed: false,
    });
  }
}
