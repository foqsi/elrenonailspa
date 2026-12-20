
import { NextRequest, NextResponse } from 'next/server';
import supabaseAdmin from '@/lib/supabaseAdmin';
import { requireAdmin } from '@/lib/adminAuth';
import { deliverGiftCardEmail } from '@/features/giftcard/sendGiftCardEmail';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Re-sends a paid gift card's email (same code and QR) to a corrected
 * recipient address, and updates the order's recipient email.
 */
export async function POST(request: NextRequest) {
  try {
    if (!(await requireAdmin())) {
      return NextResponse.json(
        { error: 'Unauthorized. Please log in again.' },
        { status: 401 }
      );
    }

    const origin = request.headers.get('origin');

    if (!origin || origin !== request.nextUrl.origin) {
      return NextResponse.json(
        { error: 'Invalid request origin.' },
        { status: 403 }
      );
    }

    const body = await request.json();

    const giftCardId =
      typeof body.giftCardId === 'string' ? body.giftCardId : '';
    const email =
      typeof body.email === 'string' ? body.email.trim() : '';
    const requestId = body.requestId;

    if (!uuidPattern.test(giftCardId)) {
      return NextResponse.json(
        { error: 'Invalid gift card.' },
        { status: 400 }
      );
    }

    if (!email || email.length > 254 || !emailPattern.test(email)) {
      return NextResponse.json(
        { error: 'Enter a valid email address.' },
        { status: 400 }
      );
    }

    // One ID per resend action, so a retried request never sends twice.
    if (typeof requestId !== 'string' || !uuidPattern.test(requestId)) {
      return NextResponse.json(
        { error: 'Invalid resend request ID.' },
        { status: 400 }
      );
    }

    const salonId = process.env.GIFT_CARD_SALON_ID;

    if (!salonId) {
      return NextResponse.json(
        { error: 'Gift card configuration is missing.' },
        { status: 500 }
      );
    }

    const { data: giftCard, error: cardError } = await supabaseAdmin
      .from('gift_cards')
      .select('id, code, status, order_id')
      .eq('id', giftCardId)
      .eq('salon_id', salonId)
      .maybeSingle();

    if (cardError) {
      console.error('Resend card lookup failed:', cardError.message);
      throw new Error('Unable to retrieve gift card.');
    }

    if (!giftCard) {
      return NextResponse.json(
        { error: 'Gift card not found.' },
        { status: 404 }
      );
    }

    if (giftCard.status === 'cancelled') {
      return NextResponse.json(
        { error: 'This gift card is cancelled and cannot be resent.' },
        { status: 409 }
      );
    }

    if (!giftCard.order_id) {
      return NextResponse.json(
        { error: 'No purchase record is linked to this gift card.' },
        { status: 409 }
      );
    }

    const { data: order, error: orderError } = await supabaseAdmin
      .from('gift_card_orders')
      .select(
        'id, recipient_name, recipient_email, purchaser_name, purchaser_email, amount, message, payment_status, email_status, email_last_error'
      )
      .eq('id', giftCard.order_id)
      .eq('salon_id', salonId)
      .maybeSingle();

    if (orderError) {
      console.error('Resend order lookup failed:', orderError.message);
      throw new Error('Unable to retrieve gift card order.');
    }

    if (!order) {
      return NextResponse.json(
        { error: 'No purchase record is linked to this gift card.' },
        { status: 409 }
      );
    }

    if (order.payment_status !== 'paid') {
      return NextResponse.json(
        { error: 'This gift card has not been paid for.' },
        { status: 409 }
      );
    }

    // The original send is still in progress (no error recorded yet).
    if (order.email_status === 'sending' && !order.email_last_error) {
      return NextResponse.json(
        {
          error:
            'The original email is still being sent. Wait a minute and refresh before resending.',
        },
        { status: 409 }
      );
    }

    const providerId = await deliverGiftCardEmail({
      to: email,
      recipientName: order.recipient_name,
      purchaserName: order.purchaser_name,
      amount: Number(order.amount),
      code: giftCard.code,
      message: order.message,
      idempotencyKey: `gift-card-resend-${order.id}-${requestId}`,
    });

    const sentAt = new Date().toISOString();

    const { error: updateError } = await supabaseAdmin
      .from('gift_card_orders')
      .update({
        recipient_email: email,
        email_status: 'sent',
        email_sent_at: sentAt,
        email_provider_id: providerId,
        email_last_error: null,
      })
      .eq('id', order.id);

    if (updateError) {
      console.error('Resend order update failed:', updateError.message);

      return NextResponse.json(
        {
          error:
            'The email was sent, but the record could not be updated. Retry to save it (the email will not be sent twice).',
        },
        { status: 500 }
      );
    }

    console.info(
      `Gift card ${giftCard.id} resent: order ${order.id} recipient changed from ${order.recipient_email} to ${email} (Resend id: ${providerId ?? 'none'})`
    );

    return NextResponse.json(
      {
        success: true,
        order: {
          recipient_name: order.recipient_name,
          recipient_email: email,
          purchaser_name: order.purchaser_name,
          purchaser_email: order.purchaser_email,
          message: order.message,
          email_status: 'sent',
          email_sent_at: sentAt,
        },
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (error) {
    console.error('Gift card resend failed:', error);

    return NextResponse.json(
      { error: 'Unable to resend the gift card email.' },
      { status: 500 }
    );
  }
}
