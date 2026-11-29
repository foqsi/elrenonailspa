
import 'server-only';

import QRCode from 'qrcode';

/**
 * Generates a PNG QR code containing the gift card's
 * unique redemption code.
 */
export async function generateGiftCardEmailQr(
  code: string
): Promise<Buffer> {
  return QRCode.toBuffer(code, {
    type: 'png',
    width: 240,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#222222',
      light: '#FFFFFF',
    },
  });
}
