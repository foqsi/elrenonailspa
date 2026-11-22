
import 'server-only';

import supabaseAdmin from '@/lib/supabaseAdmin';
import {
  getResendClient,
  GIFT_CARD_FROM_EMAIL,
} from '@/lib/resend';

import { buildGiftCardEmail } from './giftCardEmail';
import { generateGiftCardEmailQr } from './giftCardEmailQr';

export async function sendGiftCardEmail(
  orderId: string
): Promise<void> {
  const { data: order, error: orderError } = await supabaseAdmin
    .from('gift_card_orders')
    .select(
      'id, purchaser_name, recipient_name, recipient_email, amount, message, payment_status, email_status'
    )
    .eq('id', orderId)
    .single();

  if (orderError || !order) {
    throw orderError ?? new Error('Gift card order not found');
  }

  if (order.payment_status !== 'paid') {
    throw new Error('Cannot email an unpaid gift card');
  }

  const { data: giftCard, error: cardError } = await supabaseAdmin
    .from('gift_cards')
    .select('code')
    .eq('order_id', orderId)
    .single();

  if (cardError || !giftCard) {
    throw cardError ?? new Error('Gift card not found');
  }

  const { data: claimed, error: claimError } =
    await supabaseAdmin.rpc('claim_gift_card_email', {
      p_order_id: orderId,
    });

  if (claimError) {
    throw claimError;
  }

  // Another request has already claimed or sent this email.
  if (!claimed) return;

  try {
    // Generate the email content.
    const html = buildGiftCardEmail({
      recipientName: order.recipient_name,
      purchaserName: order.purchaser_name,
      amount: Number(order.amount),
      code: giftCard.code,
      message: order.message,
    });

    // Generate the QR code attachment.
    const qrCode = await generateGiftCardEmailQr(giftCard.code);

    // Submit the email to Resend.
    const { data, error } = await getResendClient().emails.send(
      {
        from: GIFT_CARD_FROM_EMAIL,
        to: [order.recipient_email],
        subject: `You've received an El Reno Nail Spa eGift Card!`,
        html,
        attachments: [
          {
            filename: 'gift-card-qr.png',
            content: qrCode,
            contentId: 'gift-card-qr',
          },
        ],
      },
      {
        idempotencyKey: `gift-card-${orderId}`,
      }
    );

    if (error) {
      throw error;
    }

    // Resend accepted the email.
    // Record its submission information in Supabase.
    const { error: updateError } = await supabaseAdmin
      .from('gift_card_orders')
      .update({
        email_status: 'sent',
        email_sent_at: new Date().toISOString(),
        email_provider_id: data?.id ?? null,
        email_last_error: null,
      })
      .eq('id', orderId)
      .eq('email_status', 'sending');

    if (updateError) {
      throw updateError;
    }
  } catch (error) {
    const errorMessage =
      error instanceof Error
        ? error.message
        : String(error);

    console.error('Gift card email delivery failed:', error);

    // Record the error without automatically retrying.
    // Resend may have accepted the email before an error occurred.
    try {
      const { error: logError } = await supabaseAdmin
        .from('gift_card_orders')
        .update({
          email_last_error: errorMessage.slice(0, 1000),
        })
        .eq('id', orderId)
        .eq('email_status', 'sending');

      if (logError) {
        console.error('Unable to record email error:', logError);
      }
    } catch (logError) {
      console.error('Unable to record email error:', logError);
    }

    throw error;
  }
}
