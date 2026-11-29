
import { NextResponse } from 'next/server';
import supabaseAdmin from '@/lib/supabaseAdmin';
import { requireAdmin } from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    if (!(await requireAdmin())) {
      return NextResponse.json(
        { error: 'Unauthorized. Please log in again.' },
        { status: 401 }
      );
    }

    const salonId = process.env.GIFT_CARD_SALON_ID;

    if (!salonId) {
      return NextResponse.json(
        { error: 'Gift card configuration is missing.' },
        { status: 500 }
      );
    }

    const { data: cards, error: cardsError } =
      await supabaseAdmin
        .from('gift_cards')
        .select(
          'id, code, original_balance, current_balance, status, created_at'
        )
        .eq('salon_id', salonId)
        .order('created_at', { ascending: false });

    if (cardsError) {
      console.error('Manage cards error:', cardsError);
      throw new Error('Unable to retrieve gift cards.');
    }

    const giftCards = cards ?? [];
    const cardIds = giftCards.map((card) => card.id);

    const transactions: Array<{
      id: string;
      gift_card_id: string;
      transaction_type: string;
      amount: number;
      balance_after: number;
      notes: string | null;
      created_at: string;
    }> = [];

    if (cardIds.length > 0) {
      // Fetch transactions for this salon's gift cards.
      // Batch IDs to avoid oversized query URLs.
      for (let i = 0; i < cardIds.length; i += 100) {
        const batch = cardIds.slice(i, i + 100);

        const { data, error } = await supabaseAdmin
          .from('gift_card_transactions')
          .select(
            'id, gift_card_id, transaction_type, amount, balance_after, notes, created_at'
          )
          .in('gift_card_id', batch)
          .order('created_at', { ascending: false });

        if (error) {
          console.error('Manage transactions error:', error);
          throw new Error('Unable to retrieve transactions.');
        }

        transactions.push(...(data ?? []));
      }
    }

    transactions.sort(
      (a, b) =>
        new Date(b.created_at).getTime() -
        new Date(a.created_at).getTime()
    );

    const totalGiftCards = giftCards.length;

    const activeGiftCards = giftCards.filter(
      (card) =>
        card.status === 'active' ||
        card.status === 'partial'
    ).length;

    // Exclude cancelled cards from outstanding liability.
    const outstandingBalance = giftCards
      .filter((card) => card.status !== 'cancelled')
      .reduce(
        (sum, card) => sum + Number(card.current_balance),
        0
      );

    const codeById = new Map(
      giftCards.map((card) => [card.id, card.code])
    );

    return NextResponse.json(
      {
        summary: {
          totalGiftCards,
          activeGiftCards,
          outstandingBalance:
            Math.round(outstandingBalance * 100) / 100,
        },
        giftCards: giftCards.map((card) => ({
          ...card,
          original_balance: Number(card.original_balance),
          current_balance: Number(card.current_balance),
        })),
        transactions: transactions.map((transaction) => ({
          ...transaction,
          amount: Number(transaction.amount),
          balance_after: Number(transaction.balance_after),
          code: codeById.get(transaction.gift_card_id) ?? 'Unknown',
        })),
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (error) {
    console.error('Gift card management error:', error);

    return NextResponse.json(
      { error: 'Unable to load gift card management data.' },
      { status: 500 }
    );
  }
}
