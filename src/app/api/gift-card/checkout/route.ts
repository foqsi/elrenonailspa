import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import supabaseAdmin from '@/lib/supabaseAdmin';

export const runtime = 'nodejs';
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: NextRequest) {
  let orderId: string | undefined;
  try {
    const body = await request.json();
    const { amount, recipientName, recipientEmail, purchaserName, purchaserEmail, message = '' } = body;
    const cents = Math.round(Number(amount) * 100);
    if (!Number.isFinite(Number(amount)) || !Number.isSafeInteger(cents) || cents < 1000 || cents > 50000 || Math.abs(Number(amount) * 100 - cents) > 0.000001) {
      return NextResponse.json({ error: 'Amount must be between $10 and $500.' }, { status: 400 });
    }
    if ([recipientName, purchaserName].some(v => typeof v !== 'string' || !v.trim() || v.length > 100) ||
        [recipientEmail, purchaserEmail].some(v => typeof v !== 'string' || v.length > 254 || !emailPattern.test(v)) ||
        typeof message !== 'string' || message.length > 250) {
      return NextResponse.json({ error: 'Please check the recipient and purchaser details.' }, { status: 400 });
    }
    const salonId = process.env.GIFT_CARD_SALON_ID;
    if (!salonId || !process.env.STRIPE_SECRET_KEY) throw new Error('Missing gift card configuration');
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
    const { data: order, error: insertError } = await supabaseAdmin.from('gift_card_orders').insert({
      salon_id: salonId,
      purchaser_name: purchaserName.trim(), purchaser_email: purchaserEmail.trim(),
      recipient_name: recipientName.trim(), recipient_email: recipientEmail.trim(),
      amount: cents / 100, message: message.trim(), payment_status: 'pending',
    }).select('id').single();
    if (insertError || !order?.id) {
      throw insertError || new Error('Unable to create pending order');
    }

    const createdOrderId: string = order.id;
    orderId = createdOrderId;

    // Prefer a fixed configured origin in production; never trust an arbitrary Host header.
    const origin = process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin;
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: purchaserEmail.trim(),
      client_reference_id: createdOrderId,
      metadata: {
        gift_card_order_id: createdOrderId,
        salon_id: salonId,
      },
      line_items: [{ price_data: { currency: 'usd', unit_amount: cents, product_data: { name: 'El Reno Nail Spa eGift Card' } }, quantity: 1 }],
      success_url: `${origin}/gift-card/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/gift-card?checkout=cancelled`,
    }, { idempotencyKey: `gift-card-checkout-${orderId}` });
    if (!session.url) throw new Error('Stripe did not return a checkout URL');
    const { error: updateError } = await supabaseAdmin.from('gift_card_orders').update({ payment_reference: session.id }).eq('id', orderId);
    if (updateError) {
      await stripe.checkout.sessions.expire(session.id).catch(() => undefined);
      throw updateError;
    }
    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error('Gift card checkout error:', error);
    if (orderId) await supabaseAdmin.from('gift_card_orders').update({ payment_status: 'failed' }).eq('id', orderId).eq('payment_status', 'pending');
    return NextResponse.json({ error: 'Unable to start checkout. Please try again.' }, { status: 500 });
  }
}
