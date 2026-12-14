import { ManualGatewayConfig } from '../types/index.js';

export const DEFAULT_MANUAL_GATEWAY_CONFIG: ManualGatewayConfig = {
  upiId: 'merchant@okaxis',
  upiPayeeName: 'AppAssistServices',
  useBrandNameAsPayee: true,
  qrMode: 'dynamic_upi',
  customQrImageUrl: '',
  galleryQrLimitEnabled: true,
  galleryQrMaxPerTx: 2000,
  galleryQrAllowSingleUpiPay: true,
  galleryQrRequireAllScreenshots: true,
  galleryQrNoticeText:
    'As per UPI guidelines, scanning a QR from Phone Gallery supports up to ₹{{limit}} per payment. Pay full ₹{{amount}} in 1 transfer via UPI ID, OR pay in {{split.count}} parts ({{split.plan}}) via Gallery QR and upload all {{split.count}} screenshots.',
  multiUpiRotationEnabled: false,
  upiRotationStrategy: 'round_robin',
  upiRotationIntervalMinutes: 10,
  lockUpiOnCheckout: true,
  upiPool: [],
  uniquePaisaEnabled: false,
  uniquePaisaMode: 'deterministic_link',
  utrValidationMode: 'flexible_min4',
  blockDuplicateUtrPending: true,
  blockDuplicateScreenshotHash: true,
  maxProofAttemptsPerLink: 5,
  convenienceFeeEnabled: false,
  convenienceFeeType: 'percent',
  convenienceFeeValue: 0,
  convenienceFeeLabel: 'Platform Convenience Fee',
  redirectOnApproveUrl: '',
  redirectDelaySeconds: 4,
  methodTabsEnabled: false,
  showNeedHelpWhatsapp: false,
  helpWhatsappLabel: 'Need Help? Chat on WhatsApp',
  autoPollStatusSeconds: 4,
  showUpiApps: true,
  showBankDetails: false,
  bankHolderName: '',
  bankName: '',
  bankAccountNumber: '',
  bankIfsc: '',
  directOpen: false,
  useBrandTheme: true,
  customPrimaryColor: '#0f766e',
  customSecondaryColor: '#0d9488',
  customBackgroundColor: '#f0fdfa',
  customButtonColor: '#0f766e',
  presetKey: 'split_qr_pro',
  layoutStyle: 'split',
  headerStyle: 'brand_banner',
  timerFormat: 'compact',
  upiAppsTitle: 'Instant Pay via Installed UPI App',
  enabledUpiApps: ['paytm', 'phonepe', 'gpay', 'any_upi'],
  upiAppsColumns: 4,
  showRecommendedBadge: false,
  recommendedBadgeText: 'Recommended',
  upiFieldLabel: 'UPI ID',
  upiCopyButtonText: 'Copy UPI',
  upiWarningText: '',
  qrPlacement: 'top_card',
  qrToggleButtonText: 'Show Scan QR Code',
  screenshotMode: 'required',
  utrPrefixTag: '',
  instructionsStyle: 'numbered_badge',
  showNoticeCard: false,
  noticeTitle: 'Notice:',
  noticeItems: [
    'Please ensure you enter the exact amount ₹{{amount}} to avoid payment delays.',
    'Keep a screenshot or UTR reference until status shows verified.',
  ],
  showBrandLogo: true,
  showBrandName: true,
  showAmount: true,
  showCustomerName: true,
  showCustomerMobile: true,
  showOrderNumber: true,
  showLoanOrderNumber: true,
  showRepaymentDate: true,
  showPanNumber: true,
  showCustomerBankAccount: true,
  showExecutiveName: true,
  showBrandSupport: true,
  pageTitle: '{{brand.name}} Direct UPI Checkout',
  pageSubtitle: 'Scan QR or pay via UPI ID, then submit your 12-digit UTR & payment screenshot for instant approval.',
  qrSectionTitle: 'Scan & Pay ₹{{amount}}',
  upiSectionTitle: 'Or Pay Directly to UPI ID',
  customNoticeBanner: '',
  instructionsTitle: 'Payment Instructions',
  instructions: [
    'Verify the payable amount ₹{{amount}} before confirming in your UPI app.',
    'Copy the 12-digit UTR / UPI Reference Number from your payment receipt.',
    'Upload a clear screenshot showing transaction status, amount, and UTR number.',
  ],
  proofSectionTitle: 'Submit Payment Proof',
  utrRequired: true,
  utrLabel: 'UTR / UPI Reference Number',
  utrPlaceholder: 'Enter 12-digit UTR / Transaction Ref No.',
  screenshotRequired: true,
  screenshotLabel: 'Payment Screenshot',
  payerUpiFieldEnabled: true,
  payerUpiLabel: 'Payer UPI ID / Remarks (Optional)',
  submitButtonText: 'Submit Payment for Verification',
  pendingReviewTitle: 'Payment Proof Under Review',
  pendingReviewMessage:
    'We have received your UTR and screenshot for ₹{{amount}}. Our accounts team is verifying your transfer—this page updates automatically once approved.',
  countdownEnabled: true,
  countdownMinutes: 15,
  footerText: 'Official Manual UPI Verification • {{brand.name}}',
};

export interface ManualGatewayPreset {
  key: 'cashier_pro' | 'split_qr_pro' | 'compact_express';
  name: string;
  badge: string;
  description: string;
  patch: Partial<ManualGatewayConfig>;
}

export const MANUAL_GATEWAY_PRESETS: ManualGatewayPreset[] = [
  {
    key: 'cashier_pro',
    name: 'Cashier Pro (Recording Exact Match)',
    badge: 'Video Match',
    description:
      'Centered clock countdown (9 : 57) + big ₹ amount, Paytm/PhonePe 2-col tiles, Manual Transfer card with red Recommended pill, blue COPY button, * UTR + Submit UTR bar, red bold instructions & bottom Notice box.',
    patch: {
      presetKey: 'cashier_pro',
      layoutStyle: 'cashier_pro',
      headerStyle: 'centered_clock_amount',
      timerFormat: 'spaced',
      countdownEnabled: true,
      countdownMinutes: 10,
      useBrandTheme: false,
      customPrimaryColor: '#2563eb',
      customSecondaryColor: '#1d4ed8',
      customBackgroundColor: '#f5f6fa',
      customButtonColor: '#0284c7',
      showUpiApps: true,
      upiAppsTitle: 'Pay via UPI App',
      enabledUpiApps: ['paytm', 'phonepe'],
      upiAppsColumns: 2,
      upiSectionTitle: 'Manual Transfer',
      showRecommendedBadge: true,
      recommendedBadgeText: 'Recommended',
      upiFieldLabel: 'UPI ID',
      upiCopyButtonText: 'COPY',
      upiWarningText: 'Get new UPI every time, do not save.',
      qrPlacement: 'collapsible_toggle',
      qrToggleButtonText: 'Show Scan QR Code',
      proofSectionTitle: '12-digit UTR',
      utrRequired: true,
      utrPrefixTag: '* UTR',
      utrPlaceholder: 'Enter 12-digit UTR',
      submitButtonText: 'Submit UTR',
      screenshotMode: 'hidden',
      screenshotRequired: false,
      payerUpiFieldEnabled: false,
      instructionsStyle: 'red_bold_text',
      instructionsTitle: 'Important Guidelines',
      instructions: [
        '1.Please make sure you have installed the app.',
        "2.Don't pay for the same link repeatedly.",
      ],
      showNoticeCard: true,
      noticeTitle: 'Notice:',
      noticeItems: [
        '1.Please ensure that the transfer amount matches the order amount to avoid transaction failure.',
        '2.Please note that each UPI can only be used once. Do not transfer repeatedly to avoid any financial loss.',
        '3.This page is only valid for one transaction. If you need to make another payment, please request a new link.',
      ],
      showBrandSupport: false,
    },
  },
  {
    key: 'split_qr_pro',
    name: 'UPI + Split QR Pro (₹2k Guard)',
    badge: 'Standard Pro',
    description:
      '2-column desktop cashier with Dynamic/Uploaded QR card, NPCI ₹2,000 gallery split uploader, Brand/KYC details summary, and required screenshot verification.',
    patch: {
      presetKey: 'split_qr_pro',
      layoutStyle: 'split',
      headerStyle: 'brand_banner',
      timerFormat: 'compact',
      countdownEnabled: true,
      countdownMinutes: 15,
      useBrandTheme: true,
      showUpiApps: true,
      upiAppsTitle: 'Instant Pay via Installed UPI App',
      enabledUpiApps: ['paytm', 'phonepe', 'gpay', 'any_upi'],
      upiAppsColumns: 4,
      upiSectionTitle: 'Or Pay Directly to UPI ID',
      showRecommendedBadge: false,
      upiFieldLabel: 'UPI ID',
      upiCopyButtonText: 'Copy UPI',
      upiWarningText: '',
      qrPlacement: 'top_card',
      proofSectionTitle: 'Submit Payment Proof',
      utrRequired: true,
      utrPrefixTag: '',
      utrPlaceholder: 'Enter 12-digit UTR / Transaction Ref No.',
      submitButtonText: 'Submit Payment for Verification',
      screenshotMode: 'required',
      screenshotRequired: true,
      payerUpiFieldEnabled: true,
      instructionsStyle: 'numbered_badge',
      instructionsTitle: 'Payment Instructions',
      instructions: [
        'Verify the payable amount ₹{{amount}} before confirming in your UPI app.',
        'Copy the 12-digit UTR / UPI Reference Number from your payment receipt.',
        'Upload a clear screenshot showing transaction status, amount, and UTR number.',
      ],
      showNoticeCard: false,
      showBrandSupport: true,
    },
  },
  {
    key: 'compact_express',
    name: 'Compact Express UPI',
    badge: 'Fast Mobile',
    description:
      'Single centered column layout with optional screenshot upload, quick UPI apps + copyable VPA, and fast UTR submission.',
    patch: {
      presetKey: 'compact_express',
      layoutStyle: 'centered',
      headerStyle: 'brand_banner',
      timerFormat: 'compact',
      countdownEnabled: true,
      countdownMinutes: 12,
      useBrandTheme: true,
      showUpiApps: true,
      upiAppsTitle: 'Tap Your UPI App to Pay',
      enabledUpiApps: ['paytm', 'phonepe', 'gpay', 'bhim'],
      upiAppsColumns: 4,
      upiSectionTitle: 'Pay directly via UPI ID',
      showRecommendedBadge: true,
      recommendedBadgeText: 'Instant',
      upiFieldLabel: 'Merchant VPA',
      upiCopyButtonText: 'Copy',
      upiWarningText: 'Do not save this UPI ID for future transfers.',
      qrPlacement: 'below_upi',
      proofSectionTitle: 'Enter UTR Reference',
      utrRequired: true,
      utrPrefixTag: 'UTR',
      utrPlaceholder: '12-digit UPI Ref / UTR',
      submitButtonText: 'Verify & Complete Payment',
      screenshotMode: 'optional',
      screenshotRequired: false,
      payerUpiFieldEnabled: false,
      instructionsStyle: 'clean_bullets',
      instructionsTitle: 'Quick Steps',
      instructions: [
        'Pay exact amount ₹{{amount}} using Paytm, PhonePe, or Google Pay.',
        'Copy the 12-digit UTR number from payment history and submit above.',
      ],
      showNoticeCard: true,
      noticeTitle: 'Notice:',
      noticeItems: [
        'UTR confirmation usually completes within 1–2 minutes.',
      ],
    },
  },
];

export interface GallerySplitSlot {
  slotIndex: number;
  amount: number;
  amountFormatted: string;
  label: string;
}

export function calculateGallerySplitPlan(totalAmount: number, maxPerTx = 2000): GallerySplitSlot[] {
  const safeTotal = Math.max(0, Math.round((Number(totalAmount) || 0) * 100) / 100);
  const safeLimit = Math.max(100, Math.round((Number(maxPerTx) || 2000) * 100) / 100);
  if (safeTotal <= safeLimit) {
    return [
      {
        slotIndex: 1,
        amount: safeTotal,
        amountFormatted: safeTotal.toFixed(2),
        label: `Full Payment`,
      },
    ];
  }

  const MAX_SLOTS = 15;
  const fullChunks = Math.floor(safeTotal / safeLimit);
  const remainder = Math.round((safeTotal - fullChunks * safeLimit) * 100) / 100;
  const amounts: number[] = [];

  for (let i = 0; i < fullChunks && amounts.length < MAX_SLOTS; i++) {
    amounts.push(safeLimit);
  }
  if (remainder >= 0.01) {
    if (amounts.length < MAX_SLOTS) {
      amounts.push(remainder);
    } else {
      amounts[amounts.length - 1] = Math.round((amounts[amounts.length - 1] + remainder) * 100) / 100;
    }
  }

  const totalCount = amounts.length;
  return amounts.map((amt, idx) => ({
    slotIndex: idx + 1,
    amount: amt,
    amountFormatted: Number.isInteger(amt) ? String(amt) : amt.toFixed(2),
    label: `Part ${idx + 1} of ${totalCount}`,
  }));
}

export function interpolateManualText(
  template: string | undefined,
  vars: {
    brandName?: string;
    amount?: string;
    customerName?: string;
    orderNo?: string;
    loanNo?: string;
    limit?: string;
    splitCount?: string;
    splitPlan?: string;
  }
): string {
  if (!template) return '';
  return template
    .replace(/\{\{\s*brand\.name\s*\}\}/gi, vars.brandName || 'Merchant')
    .replace(/\{\{\s*amount\s*\}\}/gi, vars.amount || '0.00')
    .replace(/\{\{\s*customer\.name\s*\}\}/gi, vars.customerName || 'Customer')
    .replace(/\{\{\s*order\.no\s*\}\}/gi, vars.orderNo || '')
    .replace(/\{\{\s*loan\.no\s*\}\}/gi, vars.loanNo || vars.orderNo || '')
    .replace(/\{\{\s*limit\s*\}\}/gi, vars.limit || '2000')
    .replace(/\{\{\s*split\.count\s*\}\}/gi, vars.splitCount || '1')
    .replace(/\{\{\s*split\.plan\s*\}\}/gi, vars.splitPlan || vars.amount || '');
}

export async function compressImageToDataUrl(file: File, maxDim = 1200, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed);
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}
