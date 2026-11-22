
import { NextRequest, NextResponse } from 'next/server';
import supabaseAdmin from '@/lib/supabaseAdmin';
import { requireAdmin } from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    if (!(await requireAdmin())) {
      return NextResponse.json(
        { error: 'Unauthorized. Please log in again.' },
        { status: 401 }
      );
    }

    const origin = request.headers.get('origin');
    const expectedOrigin = request.nextUrl.origin;

    if (!origin || origin !== expectedOrigin) {
      return NextResponse.json(
        { error: 'Invalid request origin.' },
        { status: 403 }
      );
    }

    const body = await request.json();

    const code =
      typeof body.code === 'string'
        ? body.code.trim().toUpperCase()
        : '';

    const amount = body.amount;
    const idempotencyKey = body.idempotencyKey;

    if (!code || code.length > 128) {
      return NextResponse.json(
        { error: 'Invalid gift card code.' },
        { status: 400 }
      );
    }

    if (
      typeof amount !== 'string' ||
      !/^\d+(\.\d{1,2})?$/.test(amount) ||
      Number(amount) <= 0 ||
      !Number.isSafeInteger(Math.round(Number(amount) * 100))
    ) {
      return NextResponse.json(
        { error: 'Enter a valid redemption amount.' },
        { status: 400 }
      );
    }

    // Require a valid UUID for every redemption.
    if (
      typeof idempotencyKey !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        idempotencyKey
      )
    ) {
      return NextResponse.json(
        { error: 'Invalid redemption request ID.' },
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

    const { data, error } = await supabaseAdmin.rpc(
      'redeem_gift_card',
      {
        p_salon_id: salonId,
        p_code: code,
        p_amount: amount,
        p_idempotency_key: idempotencyKey,
      }
    );

    if (error) {
      const message = error.message;

      if (message.includes('CARD_NOT_FOUND')) {
        return NextResponse.json(
          { error: 'Gift card not found.' },
          { status: 404 }
        );
      }

      if (message.includes('INSUFFICIENT_BALANCE')) {
        return NextResponse.json(
          {
            error:
              'Insufficient balance. Please look up the card again.',
          },
          { status: 409 }
        );
      }

      if (message.includes('CARD_NOT_ACTIVE')) {
        return NextResponse.json(
          { error: 'This gift card cannot be redeemed.' },
          { status: 409 }
        );
      }

      if (message.includes('IDEMPOTENCY_KEY_CONFLICT')) {
        return NextResponse.json(
          {
            error:
              'This redemption request ID was already used for a different transaction.',
          },
          { status: 409 }
        );
      }

      if (
        message.includes('INVALID_AMOUNT') ||
        message.includes('INVALID_CARD') ||
        message.includes('INVALID_IDEMPOTENCY_KEY')
      ) {
        return NextResponse.json(
          { error: 'Invalid redemption request.' },
          { status: 400 }
        );
      }

      console.error('Gift card redemption failed:', error);

      return NextResponse.json(
        { error: 'Unable to complete redemption.' },
        { status: 500 }
      );
    }

    const result = data?.[0];

    if (!result) {
      return NextResponse.json(
        { error: 'No redemption result returned.' },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        transactionId: result.transaction_id,
        giftCard: {
          id: result.card_id,
          code: result.card_code,
          original_balance: Number(result.original_balance),
          current_balance: Number(result.remaining_balance),
        },
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (error) {
    console.error('Redemption request failed:', error);

    return NextResponse.json(
      { error: 'An unexpected error occurred.' },
      { status: 500 }
    );
  }
}
