
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Search, CreditCard, History, Gift, AlertCircle,
  Camera, X, CheckCircle2, ScanLine, Loader2,
  RefreshCw, Mail,
} from 'lucide-react';

type GiftCardTab = 'lookup' | 'manage';
type CardStatus = 'active' | 'partial' | 'redeemed' | 'cancelled';

type GiftCardOrder = {
  recipient_name: string | null;
  recipient_email: string | null;
  purchaser_name: string | null;
  purchaser_email: string | null;
  message: string | null;
  email_status: string | null;
  email_sent_at: string | null;
};

type GiftCard = {
  id: string;
  code: string;
  original_balance: number;
  current_balance: number;
  status: CardStatus;
  created_at: string;
  // Only returned by the lookup endpoint.
  order?: GiftCardOrder | null;
};

type Transaction = {
  id: string;
  gift_card_id: string;
  code: string;
  transaction_type: string;
  amount: number;
  balance_after: number;
  notes: string | null;
  created_at: string;
};

type ManagementData = {
  summary: {
    totalGiftCards: number;
    activeGiftCards: number;
    outstandingBalance: number;
  };
  giftCards: GiftCard[];
  transactions: Transaction[];
};

const formatMoney = (value: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(value);

const formatDate = (value: string) =>
  new Date(value).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

function formatGiftCardCode(value: string): string {
  const cleaned = value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 20);

  return (cleaned.match(/.{1,4}/g) ?? []).join('-');
}

function extractCode(value: string): string {
  const trimmed = value.trim();

  try {
    const url = new URL(trimmed);
    return formatGiftCardCode(
      url.searchParams.get('code') || trimmed
    );
  } catch {
    return formatGiftCardCode(trimmed);
  }
}

function cardStatus(card: GiftCard) {
  if (card.status === 'cancelled') return 'Cancelled';
  if (card.status === 'redeemed' || card.current_balance <= 0)
    return 'Fully Redeemed';
  if (card.status === 'partial' ||
      card.current_balance < card.original_balance)
    return 'Partially Redeemed';
  return 'Active';
}

function statusClass(card: GiftCard) {
  if (card.status === 'cancelled')
    return 'bg-red-100 text-red-700';
  if (card.status === 'redeemed' || card.current_balance <= 0)
    return 'bg-gray-200 text-gray-700';
  if (card.status === 'partial' ||
      card.current_balance < card.original_balance)
    return 'bg-amber-100 text-amber-800';
  return 'bg-green-100 text-green-700';
}

function emailStatusLabel(order: GiftCardOrder) {
  if (order.email_status === 'sent') {
    return order.email_sent_at
      ? `Sent ${formatDate(order.email_sent_at)}`
      : 'Sent';
  }
  if (order.email_status === 'sending') return 'Sending / unconfirmed';
  return 'Not sent';
}

const inputClass =
  'w-full rounded-lg border border-gray-300 px-4 py-3 ' +
  'text-gray-900 outline-none focus:ring-2 ' +
  'focus:ring-red-400 bg-white';

const cardClass =
  'bg-white rounded-xl shadow-sm border border-gray-200 p-5';

const buttonClass =
  'flex items-center justify-center gap-2 rounded-lg ' +
  'px-4 py-3 font-medium transition disabled:opacity-50';

export default function GiftCardManager() {
  const [activeTab, setActiveTab] =
    useState<GiftCardTab>('lookup');

  const [code, setCode] = useState('');
  const [amount, setAmount] = useState('');
  const [giftCard, setGiftCard] = useState<GiftCard | null>(null);

  const [scanning, setScanning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [confirmRedeem, setConfirmRedeem] = useState(false);
  const [pendingRetry, setPendingRetry] = useState(false);

  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [management, setManagement] =
    useState<ManagementData | null>(null);
  const [manageLoading, setManageLoading] = useState(false);
  const [manageError, setManageError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const scannerRef = useRef<{
    stop: () => Promise<void>;
    clear: () => void;
  } | null>(null);

  const scannerElementId = 'gift-card-qr-reader';

  const pendingRedemptionRef = useRef<{
    cardId: string;
    code: string;
    amount: string;
    idempotencyKey: string;
  } | null>(null);

  const [resendOpen, setResendOpen] = useState(false);
  const [resendEmail, setResendEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resendError, setResendError] = useState('');
  // Reused across retries of the same resend, so it never sends twice.
  const resendRequestIdRef = useRef<string | null>(null);

  const resetLookup = useCallback(() => {
    if (pendingRedemptionRef.current) return;
    setResendOpen(false);
    setGiftCard(null);
    setError('');
    setMessage('');
    setAmount('');
    setConfirmRedeem(false);
  }, []);

  // LOAD MANAGEMENT DATA
  const loadManagement = useCallback(async () => {
    setManageLoading(true);
    setManageError('');

    try {
      const response = await fetch('/api/admin/gift-cards/manage', {
        cache: 'no-store',
        credentials: 'same-origin',
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || 'Unable to load management data.'
        );
      }

      setManagement(data);
    } catch (err) {
      setManageError(
        err instanceof Error ? err.message : 'Unable to load data.'
      );
    } finally {
      setManageLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'manage') {
      void loadManagement();
    }
  }, [activeTab, loadManagement]);

  // LOOKUP
  const lookupGiftCard = async (inputCode?: string) => {
    if (pendingRedemptionRef.current) {
      setError('Resolve the pending redemption before looking up another card.');
      return;
    }
    const searchCode = extractCode(inputCode ?? code);

    if (!searchCode) {
      setError('Please enter a gift card code.');
      return;
    }

    setCode(searchCode);
    resetLookup();
    setLoading(true);

    try {
      const response = await fetch(
        `/api/admin/gift-cards/lookup?code=${encodeURIComponent(searchCode)}`,
        {
          cache: 'no-store',
          credentials: 'same-origin',
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to lookup gift card.');
      }

      if (!data.giftCard) {
        throw new Error('Gift card not found.');
      }

      setGiftCard(data.giftCard);
      setMessage('Gift card found successfully.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unexpected error.'
      );
    } finally {
      setLoading(false);
    }
  };

  // QR SCANNER
  const stopScanner = async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;

    if (scanner) {
      try {
        await scanner.stop();
      } catch {}

      try {
        scanner.clear();
      } catch {}
    }

    setScanning(false);
  };

  useEffect(() => {
    if (!scanning) return;

    let cancelled = false;

    const startScanner = async () => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');

        if (cancelled) return;

        const scanner = new Html5Qrcode(scannerElementId);
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 250, height: 250 },
          },
          async (decodedText) => {
            if (cancelled) return;
            cancelled = true;

            const scannedCode = extractCode(decodedText);

            await stopScanner();
            setCode(scannedCode);
            void lookupGiftCard(scannedCode);
          },
          () => {}
        );
      } catch (err) {
        if (!cancelled) {
          console.error('Camera access error:', err);

          const errorName =
            err instanceof Error ? err.name : '';

          if (
            errorName === 'NotAllowedError' ||
            errorName === 'PermissionDeniedError'
          ) {
            setError(
              'Camera permission was denied. On iPhone, open Safari website settings and change Camera to Allow or Ask.'
            );
          } else if (
            errorName === 'NotFoundError' ||
            errorName === 'DevicesNotFoundError'
          ) {
            setError('No camera was found on this device.');
          } else if (
            errorName === 'NotReadableError' ||
            errorName === 'TrackStartError'
          ) {
            setError(
              'The camera is being used by another app. Close other camera apps and try again.'
            );
          } else {
            setError(
              'Unable to start the camera. Check Safari permissions and make sure the website uses HTTPS.'
            );
          }
          await stopScanner();
        }
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      const scanner = scannerRef.current;
      scannerRef.current = null;

      if (scanner) {
        void scanner.stop()
          .catch(() => {})
          .then(() => {
            try {
              scanner.clear();
            } catch {}
          });
      }
    };
  }, [scanning]);

  // REDEMPTION VALIDATION
  const handleRedeem = () => {
    if (!giftCard || redeeming || pendingRedemptionRef.current) return;

    if (!['active', 'partial'].includes(giftCard.status)) {
      setError('This gift card cannot be redeemed.');
      return;
    }

    const redemptionAmount = Number(amount);

    if (
      !/^\d+(\.\d{1,2})?$/.test(amount) ||
      !Number.isFinite(redemptionAmount) ||
      redemptionAmount <= 0
    ) {
      setError('Enter a valid amount in dollars and cents.');
      return;
    }

    if (redemptionAmount > giftCard.current_balance) {
      setError('Amount exceeds the remaining balance.');
      return;
    }

    setError('');
    setConfirmRedeem(true);
  };

  // PROCESS REDEMPTION
  const confirmRedemption = async () => {
    if (!giftCard || redeeming) return;

    const cardToRedeem = giftCard;
    const amountToRedeem = amount;

    const pending = pendingRedemptionRef.current;

    // If a previous request has an uncertain outcome,
    // never create a new request until it is resolved.
    if (
      pending &&
      (pending.cardId !== cardToRedeem.id ||
        pending.amount !== amountToRedeem)
    ) {
      setError(
        'A previous redemption has an uncertain result. ' +
        'Retry that redemption before starting another.'
      );
      return;
    }

    const request = pending ?? {
      cardId: cardToRedeem.id,
      code: cardToRedeem.code,
      amount: amountToRedeem,
      idempotencyKey: crypto.randomUUID(),
    };

    pendingRedemptionRef.current = request;
    setPendingRetry(false);

    setRedeeming(true);
    setError('');
    setMessage('');

    try {
      const response = await fetch(
        '/api/admin/gift-cards/redeem',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'same-origin',
          body: JSON.stringify({
            code: request.code,
            amount: request.amount,
            idempotencyKey: request.idempotencyKey,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        // A definite rejection means this request
        // did not create a new redemption.
        if (
          [400, 401, 403, 404, 409].includes(response.status)
        ) {
          pendingRedemptionRef.current = null;
          setPendingRetry(false);
        }

        throw new Error(
          data.error || 'Unable to redeem gift card.'
        );
      }

      const newBalance = Number(
        data.giftCard.current_balance
      );

      // Redemption confirmed. Clear the pending request.
      pendingRedemptionRef.current = null;
      setPendingRetry(false);

      setGiftCard((current) => {
        if (!current || current.id !== cardToRedeem.id) {
          return current;
        }

        return {
          ...current,
          current_balance: newBalance,
          status: newBalance === 0 ? 'redeemed' : 'partial',
        };
      });

    setManagement(null);
    setAmount('');
    setConfirmRedeem(false);

    setMessage(
      `${formatMoney(Number(request.amount))} redeemed successfully. ` +
      `Remaining balance: ${formatMoney(newBalance)}.`
    );
  } catch (err) {
    if (pendingRedemptionRef.current) {
      // Keep the original request ID for retry.
      setPendingRetry(true);
      setError(
        'The redemption result could not be confirmed. ' +
        'Do not start another redemption. ' +
        'Tap Confirm again to safely retry the same request.'
      );

      // Keep the confirmation dialog open.
      setConfirmRedeem(true);
    } else {
      setPendingRetry(false);
      setConfirmRedeem(false);
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to redeem gift card.'
      );
    }
  } finally {
    setRedeeming(false);
  }
};

  // RESEND TO A DIFFERENT EMAIL
  const openResend = () => {
    if (!giftCard?.order) return;
    setResendEmail(giftCard.order.recipient_email ?? '');
    setResendError('');
    resendRequestIdRef.current = crypto.randomUUID();
    setResendOpen(true);
  };

  const confirmResend = async () => {
    if (!giftCard || resending) return;

    const email = resendEmail.trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setResendError('Enter a valid email address.');
      return;
    }

    const cardId = giftCard.id;
    const requestId =
      resendRequestIdRef.current ?? crypto.randomUUID();
    resendRequestIdRef.current = requestId;

    setResending(true);
    setResendError('');

    try {
      const response = await fetch('/api/admin/gift-cards/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ giftCardId: cardId, email, requestId }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to resend the email.');
      }

      setGiftCard((current) =>
        current && current.id === cardId
          ? { ...current, order: data.order }
          : current
      );
      setManagement(null);
      setResendOpen(false);
      resendRequestIdRef.current = null;
      setError('');
      setMessage(`Gift card email resent to ${email}.`);
    } catch (err) {
      setResendError(
        err instanceof Error ? err.message : 'Unable to resend the email.'
      );
    } finally {
      setResending(false);
    }
  };

  const filteredCards = (management?.giftCards ?? []).filter(
    (card) => {
      const matchesSearch = card.code
        .toLowerCase()
        .includes(search.toLowerCase());

      const matchesStatus =
        statusFilter === 'all' ||
        card.status === statusFilter;

      return matchesSearch && matchesStatus;
    }
  );

  const tabs = [
    { id: 'lookup', label: 'Lookup', icon: ScanLine },
    { id: 'manage', label: 'Manage', icon: History },
  ] as const;

  return (
    <div className="w-full max-w-5xl mx-auto space-y-6">
      {/* HEADER */}
      <div className="text-center">
        <div className="flex justify-center mb-3">
          <Gift className="w-10 h-10 text-red-500" />
        </div>
        <h2 className="text-2xl font-bold text-gray-900">
          Gift Card Management
        </h2>
        <p className="text-gray-500 mt-2">
          Lookup, redeem, and manage digital gift cards.
        </p>
      </div>

      {/* NAVIGATION */}
      <div className="grid grid-cols-2 gap-2 bg-gray-200 p-2 rounded-xl">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              disabled={redeeming || pendingRetry}
              onClick={() => {
                if (pendingRedemptionRef.current) return;
                setActiveTab(tab.id);
                resetLookup();
                if (scanning) void stopScanner();
              }}
              className={`flex items-center justify-center gap-2
                py-3 px-2 rounded-lg font-medium transition ${
                  activeTab === tab.id
                    ? 'bg-red-600 text-white shadow'
                    : 'text-gray-600 hover:bg-white'
                }`}
            >
              <Icon size={19} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* LOOKUP TAB */}
      {activeTab === 'lookup' && (
        <div className="space-y-5">
          <div className={cardClass}>
            <h3 className="text-xl font-semibold text-gray-900 mb-2">
              Lookup Gift Card
            </h3>
            <p className="text-sm text-gray-500 mb-5">
              Scan a customer&apos;s QR code or enter their gift card code manually.
            </p>

            {scanning ? (
              <div className="space-y-4">
                <div
                  id={scannerElementId}
                  className="w-full overflow-hidden rounded-xl border"
                />
                <button
                  type="button"
                  onClick={() => void stopScanner()}
                  className={`${buttonClass} w-full bg-gray-700 text-white`}
                >
                  <X size={18} /> Cancel Scan
                </button>
              </div>
            ) : (
              <div className="text-center space-y-4">
                <div className="flex justify-center">
                  <ScanLine size={64} className="text-red-500" />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (pendingRedemptionRef.current) return;
                    resetLookup();
                    setScanning(true);
                  }}
                  className={`${buttonClass} w-full bg-red-600 hover:bg-red-700 text-white`}
                >
                  <Camera size={20} /> Scan QR Code
                </button>
              </div>
            )}

            <div className="flex items-center gap-3 my-6">
              <div className="flex-1 h-px bg-gray-200" />
              <span className="text-xs text-gray-500 uppercase">
                Or enter code manually
              </span>
              <div className="flex-1 h-px bg-gray-200" />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void lookupGiftCard();
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-sm font-medium mb-2">
                  Gift Card Code
                </label>
                <input
                  type="text"
                  value={code}
                  disabled={pendingRetry}
                  onChange={(e) => {
                    setCode(formatGiftCardCode(e.target.value));
                    resetLookup();
                  }}
                  placeholder="ERNS-XXXX-XXXX-XXXX-XXXX"
                  className={inputClass}
                />
              </div>

              <button
                type="submit"
                disabled={loading || scanning || redeeming || pendingRetry}
                className={`${buttonClass} w-full bg-gray-900 hover:bg-gray-800 text-white`}
              >
                {loading ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : (
                  <Search size={18} />
                )}
                {loading ? 'Looking up...' : 'Lookup Gift Card'}
              </button>
            </form>
          </div>

          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">
              <AlertCircle size={20} className="shrink-0" />
              <p className="text-sm">{error}</p>
            </div>
          )}

          {message && giftCard && (
            <div role="status" className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-4 text-green-700">
              <CheckCircle2 size={20} className="shrink-0" />
              <p className="text-sm">{message}</p>
            </div>
          )}

          {giftCard && (
            <div className={cardClass}>
              <div className="flex items-center justify-between gap-3 mb-5">
                <h3 className="text-xl font-semibold text-gray-900">
                  Gift Card Details
                </h3>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap ${statusClass(giftCard)}`}>
                  {cardStatus(giftCard)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-lg bg-gray-50 p-4">
                  <p className="text-sm text-gray-500">Gift Card Code</p>
                  <p className="font-semibold text-gray-900 break-all">
                    {giftCard.code}
                  </p>
                </div>

                <div className="rounded-lg bg-gray-50 p-4">
                  <p className="text-sm text-gray-500">Original Balance</p>
                  <p className="text-xl font-bold text-gray-900">
                    {formatMoney(giftCard.original_balance)}
                  </p>
                </div>

                <div className="rounded-lg bg-green-50 p-4 sm:col-span-2">
                  <p className="text-sm text-green-700">Remaining Balance</p>
                  <p className="text-3xl font-bold text-green-700">
                    {formatMoney(giftCard.current_balance)}
                  </p>
                </div>
              </div>

              <div className="mt-6 border-t pt-5">
                <h4 className="text-lg font-semibold text-gray-900 mb-4">
                  Delivery Details
                </h4>

                {giftCard.order ? (
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div className="rounded-lg bg-gray-50 p-4 sm:col-span-2">
                      <dt className="text-gray-500">Sent To</dt>
                      <dd className="font-semibold text-gray-900 break-all">
                        {giftCard.order.recipient_email || '—'}
                      </dd>
                      {giftCard.order.recipient_name && (
                        <dd className="text-gray-600">
                          {giftCard.order.recipient_name}
                        </dd>
                      )}
                    </div>

                    <div className="rounded-lg bg-gray-50 p-4">
                      <dt className="text-gray-500">Purchased By</dt>
                      <dd className="font-semibold text-gray-900">
                        {giftCard.order.purchaser_name || '—'}
                      </dd>
                      {giftCard.order.purchaser_email && (
                        <dd className="text-gray-600 break-all">
                          {giftCard.order.purchaser_email}
                        </dd>
                      )}
                    </div>

                    <div className="rounded-lg bg-gray-50 p-4">
                      <dt className="text-gray-500">Email Delivery</dt>
                      <dd className="font-semibold text-gray-900">
                        {emailStatusLabel(giftCard.order)}
                      </dd>
                      <dd className="text-gray-600">
                        Issued {formatDate(giftCard.created_at)}
                      </dd>
                    </div>

                    {giftCard.order.message && (
                      <div className="rounded-lg bg-gray-50 p-4 sm:col-span-2">
                        <dt className="text-gray-500">Gift Message</dt>
                        <dd className="text-gray-900 whitespace-pre-wrap break-words">
                          {giftCard.order.message}
                        </dd>
                      </div>
                    )}

                    {giftCard.status !== 'cancelled' && (
                      <div className="sm:col-span-2">
                        <button
                          type="button"
                          onClick={openResend}
                          disabled={redeeming || pendingRetry}
                          className={`${buttonClass} w-full border border-gray-300 bg-white text-gray-700 hover:bg-gray-50`}
                        >
                          <Mail size={18} /> Resend to a Different Email
                        </button>
                      </div>
                    )}
                  </dl>
                ) : (
                  <p className="rounded-lg bg-gray-50 p-4 text-sm text-gray-500">
                    No purchase record is linked to this gift card.
                    Issued {formatDate(giftCard.created_at)}.
                  </p>
                )}
              </div>

              {giftCard.status === 'cancelled' && (
                <p className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-700">
                  This gift card has been cancelled and cannot be redeemed.
                </p>
              )}

              {giftCard.current_balance > 0 &&
                ['active', 'partial'].includes(giftCard.status) && (
                <div className="mt-6 border-t pt-5 space-y-4">
                  <h4 className="text-lg font-semibold text-gray-900">
                    Redeem Gift Card
                  </h4>
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      Redemption Amount ($)
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      max={giftCard.current_balance}
                      step="0.01"
                      value={amount}
                      disabled={redeeming || pendingRetry}
                      onChange={(e) => {
                        setAmount(e.target.value);
                        setError('');
                      }}
                      placeholder="0.00"
                      className={inputClass}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleRedeem}
                    disabled={redeeming || pendingRetry}
                    className={`${buttonClass} w-full bg-red-600 hover:bg-red-700 text-white`}
                  >
                    <CreditCard size={18} /> Redeem Gift Card
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MANAGE TAB */}
      {activeTab === 'manage' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-xl font-semibold text-gray-900">
              Gift Card Overview
            </h3>
            <button
              type="button"
              disabled={manageLoading}
              onClick={() => void loadManagement()}
              className={`${buttonClass} border border-gray-300 bg-white text-gray-700 hover:bg-gray-50`}
            >
              <RefreshCw size={17} className={manageLoading ? 'animate-spin' : ''} />
              Refresh
            </button>
          </div>

          {manageError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {manageError}
            </div>
          )}

          {manageLoading && !management && (
            <div className="flex items-center justify-center gap-2 py-10 text-gray-500">
              <Loader2 size={20} className="animate-spin" />
              Loading gift card records...
            </div>
          )}

          {management && (
            <>
              {/* SUMMARY */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[
                  {
                    label: 'Total Gift Cards',
                    value: management.summary.totalGiftCards.toString(),
                  },
                  {
                    label: 'Active Gift Cards',
                    value: management.summary.activeGiftCards.toString(),
                  },
                  {
                    label: 'Outstanding Balance',
                    value: formatMoney(management.summary.outstandingBalance),
                  },
                ].map((item) => (
                  <div key={item.label} className={cardClass}>
                    <p className="text-sm text-gray-500">{item.label}</p>
                    <p className="text-2xl font-bold mt-2 text-gray-900">
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* ISSUED CARDS */}
              <div className={cardClass}>
                <h3 className="text-lg font-semibold text-gray-900 mb-4">
                  Issued Gift Cards
                </h3>

                <div className="flex flex-col sm:flex-row gap-3 mb-4">
                  <div className="relative flex-1">
                    <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search gift card code..."
                      className={`${inputClass} pl-10`}
                    />
                  </div>

                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className={`${inputClass} sm:w-48`}
                  >
                    <option value="all">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="partial">Partially Redeemed</option>
                    <option value="redeemed">Fully Redeemed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>

                <p className="mb-3 text-xs text-gray-500">
                  Showing {filteredCards.length} of {management.giftCards.length} gift cards
                </p>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-gray-100 text-gray-700">
                      <tr>
                        <th className="p-3">Code</th>
                        <th className="p-3">Original</th>
                        <th className="p-3">Remaining</th>
                        <th className="p-3">Status</th>
                        <th className="p-3">Issued</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCards.map((card) => (
                        <tr key={card.id} className="border-b border-gray-100 hover:bg-gray-50">
                          <td className="p-3 font-medium whitespace-nowrap">
                            <button
                              type="button"
                              className="text-red-600 hover:underline"
                              onClick={() => {
                                setCode(card.code);
                                setActiveTab('lookup');
                                resetLookup();
                                void lookupGiftCard(card.code);
                              }}
                            >
                              {card.code}
                            </button>
                          </td>
                          <td className="p-3 whitespace-nowrap">
                            {formatMoney(card.original_balance)}
                          </td>
                          <td className="p-3 font-semibold whitespace-nowrap">
                            {formatMoney(card.current_balance)}
                          </td>
                          <td className="p-3">
                            <span className={`inline-block whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${statusClass(card)}`}>
                              {cardStatus(card)}
                            </span>
                          </td>
                          <td className="p-3 whitespace-nowrap text-gray-500">
                            {formatDate(card.created_at)}
                          </td>
                        </tr>
                      ))}
                      {filteredCards.length === 0 && (
                        <tr>
                          <td colSpan={5} className="p-8 text-center text-gray-500">
                            No gift cards match your search.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* TRANSACTION HISTORY */}
              <div className={cardClass}>
                <h3 className="text-lg font-semibold text-gray-900 mb-2">
                  Transaction History
                </h3>
                <p className="text-sm text-gray-500 mb-4">
                  Redemption, refund, and adjustment records.
                </p>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-gray-100 text-gray-700">
                      <tr>
                        <th className="p-3">Date</th>
                        <th className="p-3">Gift Card</th>
                        <th className="p-3">Type</th>
                        <th className="p-3">Amount</th>
                        <th className="p-3">Balance After</th>
                      </tr>
                    </thead>
                    <tbody>
                      {management.transactions.map((transaction) => (
                        <tr key={transaction.id} className="border-b border-gray-100">
                          <td className="p-3 whitespace-nowrap text-gray-500">
                            {formatDate(transaction.created_at)}
                          </td>
                          <td className="p-3 font-medium whitespace-nowrap">
                            {transaction.code}
                          </td>
                          <td className="p-3 capitalize">
                            {transaction.transaction_type}
                          </td>
                          <td className="p-3 whitespace-nowrap">
                            {formatMoney(transaction.amount)}
                          </td>
                          <td className="p-3 font-semibold whitespace-nowrap">
                            {formatMoney(transaction.balance_after)}
                          </td>
                        </tr>
                      ))}
                      {management.transactions.length === 0 && (
                        <tr>
                          <td colSpan={5} className="p-8 text-center text-gray-500">
                            No transactions recorded yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* CONFIRM REDEMPTION */}
      {confirmRedeem && giftCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="redeem-confirm-title"
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
          >
            <div className="text-center mb-6">
              <div className="flex justify-center mb-3">
                <CreditCard className="h-10 w-10 text-red-600" />
              </div>
              <h3 id="redeem-confirm-title" className="text-xl font-bold text-gray-900">
                Confirm Redemption
              </h3>
              <p className="mt-2 text-sm text-gray-500">
                Please verify the amount before continuing.
              </p>
            </div>

            <div className="space-y-3 rounded-lg bg-gray-50 p-4">
              <div className="flex justify-between gap-3 text-sm">
                <span className="text-gray-500">Gift Card</span>
                <span className="font-medium text-gray-900 break-all text-right">
                  {giftCard.code}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Current Balance</span>
                <span className="font-medium">
                  {formatMoney(giftCard.current_balance)}
                </span>
              </div>
              <div className="flex justify-between border-t pt-3">
                <span className="font-semibold">Redemption Amount</span>
                <span className="text-xl font-bold text-red-600">
                  {formatMoney(Number(amount))}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Expected Remaining</span>
                <span className="font-semibold text-green-700">
                  {formatMoney(
                    Math.round(
                      (giftCard.current_balance - Number(amount)) * 100
                    ) / 100
                  )}
                </span>
              </div>
            </div>

            {pendingRetry && (
              <div role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                The previous redemption may already have succeeded. Do not start another redemption.
                Tap Retry Safely to check the same request without deducting twice.
              </div>
            )}

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                disabled={redeeming || pendingRetry}
                onClick={() => setConfirmRedeem(false)}
                className="flex-1 rounded-lg border border-gray-300 py-3 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={redeeming}
                onClick={() => void confirmRedemption()}
                className="flex-1 rounded-lg bg-red-600 py-3 font-medium text-white hover:bg-red-700 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {redeeming ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    Processing
                  </>
                ) : (
                  pendingRetry ? 'Retry Safely' : 'Confirm'
                )}
              </button>
            </div>

            <p className="mt-4 text-center text-xs text-gray-500">
              This action will deduct money from the gift card.
            </p>
          </div>
        </div>
      )}

      {/* RESEND GIFT CARD EMAIL */}
      {resendOpen && giftCard?.order && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="resend-title"
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
          >
            <div className="text-center mb-6">
              <div className="flex justify-center mb-3">
                <Mail className="h-10 w-10 text-red-600" />
              </div>
              <h3 id="resend-title" className="text-xl font-bold text-gray-900">
                Resend Gift Card Email
              </h3>
              <p className="mt-2 text-sm text-gray-500">
                Sends the same gift card email, code, and QR code to a new
                address, and updates the recipient on file.
              </p>
            </div>

            <div className="space-y-3 rounded-lg bg-gray-50 p-4 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-gray-500">Gift Card</span>
                <span className="font-medium text-gray-900 break-all text-right">
                  {giftCard.code}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-gray-500">Currently Sent To</span>
                <span className="font-medium text-gray-900 break-all text-right">
                  {giftCard.order.recipient_email || '—'}
                </span>
              </div>
            </div>

            <div className="mt-4">
              <label htmlFor="resend-email" className="block text-sm font-medium mb-2">
                New Recipient Email
              </label>
              <input
                id="resend-email"
                type="email"
                value={resendEmail}
                maxLength={254}
                disabled={resending}
                onChange={(e) => {
                  setResendEmail(e.target.value);
                  setResendError('');
                  // A different address is a new send.
                  resendRequestIdRef.current = crypto.randomUUID();
                }}
                placeholder="their@email.com"
                className={inputClass}
              />
              {giftCard.order.purchaser_email &&
                giftCard.order.purchaser_email !== resendEmail.trim() && (
                <button
                  type="button"
                  disabled={resending}
                  onClick={() => {
                    setResendEmail(giftCard.order?.purchaser_email ?? '');
                    setResendError('');
                    resendRequestIdRef.current = crypto.randomUUID();
                  }}
                  className="mt-2 text-sm text-red-600 hover:underline disabled:opacity-50"
                >
                  Use purchaser email ({giftCard.order.purchaser_email})
                </button>
              )}
            </div>

            {resendError && (
              <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {resendError}
              </div>
            )}

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                disabled={resending}
                onClick={() => setResendOpen(false)}
                className="flex-1 rounded-lg border border-gray-300 py-3 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  resending ||
                  !resendEmail.trim() ||
                  resendEmail.trim().toLowerCase() ===
                    (giftCard.order.recipient_email ?? '').toLowerCase()
                }
                onClick={() => void confirmResend()}
                className="flex-1 rounded-lg bg-red-600 py-3 font-medium text-white hover:bg-red-700 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {resending ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    Sending
                  </>
                ) : (
                  'Send Email'
                )}
              </button>
            </div>

            <p className="mt-4 text-center text-xs text-gray-500">
              The original email can&apos;t be recalled. The same code stays valid.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
