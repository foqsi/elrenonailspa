
export interface GiftCardEmailData {
  recipientName: string;
  purchaserName: string;
  amount: number;
  code: string;
  message?: string | null;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };

    return entities[char];
  });
}

export function buildGiftCardEmail(data: GiftCardEmailData): string {
  const recipient = escapeHtml(data.recipientName);
  const purchaser = escapeHtml(data.purchaserName);
  const code = escapeHtml(data.code);
  const amount = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(data.amount);

  const message = data.message?.trim()
    ? `<div style="margin:24px 0;padding:16px;background:#fff5f7;border-radius:8px;">
         <p style="margin:0 0 8px;font-weight:bold;">Personal Message</p>
         <p style="white-space:pre-wrap;">${escapeHtml(data.message.trim())}</p>
       </div>`
    : '';

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>El Reno Nail Spa Gift Card</title>
    </head>
    <body style="margin:0;padding:32px 16px;background:#f7f7f7;font-family:Arial,sans-serif;color:#333;">
      <div style="max-width:560px;margin:auto;background:#fff;border-radius:12px;padding:32px;text-align:center;">
        <h1 style="color:#b45b79;">El Reno Nail Spa</h1>
        <h2>You've Received an eGift Card!</h2>

        <p>Hello ${recipient},</p>
        <p>${purchaser} has sent you a gift card!</p>

        <div style="margin:28px 0;padding:24px;border:2px solid #b45b79;border-radius:12px;">
          <p style="margin:0;color:#666;">Gift Card Value</p>
          <h1 style="font-size:40px;color:#b45b79;">${amount}</h1>

          <p style="color:#666;">Your Gift Card Code</p>
          <p style="font-size:22px;font-weight:bold;letter-spacing:2px;overflow-wrap:anywhere;">
            ${code}
          </p>
          <div style="margin-top:24px;text-align:center;">
            <img
              src="cid:gift-card-qr"
              alt="Gift Card QR Code"
              width="200"
              height="200"
              style="display:block;margin:0 auto;"
            />
            <p style="font-size:13px;color:#666;margin-top:12px;">
              Present this QR code at El Reno Nail Spa to redeem your gift card.
            </p>
          </div>
        </div>

        ${message}

        <p>Present your gift card code when visiting El Reno Nail Spa.</p>
        <p style="font-size:13px;color:#777;">
          Keep this email for your records. Gift cards are redeemed
          through El Reno Nail Spa.
        </p>

        <p style="margin-top:32px;">
          Thank you for choosing El Reno Nail Spa!
        </p>
      </div>
    </body>
    </html>
  `;
}
