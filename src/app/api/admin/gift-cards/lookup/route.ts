
import { NextRequest, NextResponse } from 'next/server';
import supabaseAdmin from '@/lib/supabaseAdmin';
import { requireAdmin } from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    // Require a valid admin session.
    if (!(await requireAdmin())) {
      return NextResponse.json(
        { error: 'Unauthorized. Please log in again.' },
        { status: 401 }
      );
    }

    const code = request.nextUrl.searchParams
      .get('code')
      ?.trim()
      .toUpperCase();

    if (!code || code.length > 128) {
      return NextResponse.json(
        { error: 'Please enter a valid gift card code.' },
        { status: 400 }
      );
    }

    const salonId = process.env.GIFT_CARD_SALON_ID;

    if (!salonId) {
      console.error('GIFT_CARD_SALON_ID is not configured.');

      return NextResponse.json(
        { error: 'Gift card lookup is unavailable.' },
        { status: 500 }
      );
    }

    const { data: giftCard, error } = await supabaseAdmin
      .from('gift_cards')
      .select(
        'id, code, original_balance, current_balance, status, created_at'
      )
      .eq('salon_id', salonId)
      .eq('code', code)
      .maybeSingle();

    if (error) {
      console.error('Gift card lookup failed:', error.message);

      return NextResponse.json(
        { error: 'Unable to retrieve gift card.' },
        { status: 500 }
      );
    }

    if (!giftCard) {
      return NextResponse.json(
        { error: 'Gift card not found.' },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        giftCard: {
          id: giftCard.id,
          code: giftCard.code,
          original_balance: Number(
            giftCard.original_balance
          ),
          current_balance: Number(
            giftCard.current_balance
          ),
          status: giftCard.status,
          created_at: giftCard.created_at,
        },
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (error) {
    console.error('Gift card lookup error:', error);

    return NextResponse.json(
      { error: 'An unexpected error occurred.' },
      { status: 500 }
    );
  }
}
