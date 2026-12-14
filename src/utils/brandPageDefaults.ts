import { BrandPageConfig } from '../types/index.js';

export const DEFAULT_BRAND_PAGE_CONFIG: Required<BrandPageConfig> = {
  renderMode: 'visual_builder',
  presetKey: 'samvit_classic',

  headerStyle: 'gradient_rounded',
  headerGradientFrom: '',
  headerGradientTo: '',
  cardRadius: 'rounded-3xl',
  showHeaderLogo: true,
  logoContainerStyle: 'pill_glass',
  headerSubtitle: '',
  showMaskedMobile: true,
  mobilePrefixLabel: 'Mobile Number:',

  payableAmountLabel: 'Total Payable Amount',
  dueDateLabel: 'Due Date',
  currencySymbol: '₹',
  showDecimals: true,
  orderNoPrefix: 'Order NO.',
  statusBadgeText: 'AUTO',
  statusPendingText: 'Link Pending',
  statusPartialText: 'Partial Paid',
  statusBadgeStyle: 'blue_soft',
  gridDividerStyle: 'dashed',
  receiptButtonText: 'Receipt',

  showDetailsCard: true,
  detailsCardTitle: 'KYC & LOAN DETAILS',
  showLoanAmount: true,
  loanAmountLabel: 'Loan Amount',
  showDisbursedAmount: true,
  disbursedAmountLabel: 'Disbursed Amount',
  showLoanTerm: true,
  loanTermLabel: 'Loan Term',
  defaultLoanTerm: '7 Days',
  showInterest: true,
  interestLabel: 'Interest',
  showOverdueFee: true,
  overdueFeeLabel: 'Overdue Fee',
  showCustomerName: true,
  customerNameLabel: 'Customer Name',
  showPan: true,
  panLabel: 'PAN Number',
  showBankAccount: true,
  bankAccountLabel: 'Bank Account',
  showExecutive: true,
  executiveLabel: 'Executive Name',
  showOrderSummaryRow: true,
  orderSummaryFormat: '{{brand.name}} ({{order.no}})',
  showTotalPayableRow: true,

  showConsentLine: true,
  consentPrefixText: "I have read and agreed to {{brand.name}}'s",
  sanctionLinkText: 'Sanction Letter',
  consentAndText: 'and',
  contractLinkText: 'Loan Service Contract',
  sanctionModalBody:
    'This digital Sanction Summary confirms the approved principal, tenure, applicable interest, and late fee schedule for Order #{{order.no}} issued to {{customer.name}}. Timely repayment updates your credit standing.',
  contractModalBody:
    'By proceeding with repayment of {{currency}} {{amount}} to {{brand.name}}, you confirm settlement toward your active loan obligation under registered mobile {{customer.mobile}}.',
  legalModalButtonText: 'I Understand',

  ctaLayout: 'single',
  secondaryButtonText: 'Repayment',
  secondaryButtonBg: '#ede9fe',
  secondaryButtonTextColor: '#6d28d9',
  primaryButtonText: 'PAY NOW',
  primaryButtonGradientFrom: '',
  primaryButtonGradientTo: '',
  showHotBadge: false,
  hotBadgeText: '95% Choices',
  showPromoNote: false,
  promoNoteText: 'Repay from APP will help you to get Higher Limit',
  showEncryptedFooter: true,
  encryptedFooterText: '256-Bit Encrypted Checkout • {{brand.name}}',

  showPrePaySheet: false,
  prePayTitle: 'Pay to {{brand.name}}',
  showWalletRow: true,
  walletLabel: 'Wallet',
  walletBalanceText: '-₹0',
  walletAvailableText: 'Available balance: ₹0',
  showWalletShortfallAlert: true,
  walletShortfallText:
    'Insufficient wallet balance, pay another {{currency}}{{amount}} via UPI to complete your order.',
  upiOptionLabel: 'UPI',
  upiBadgeText: 'UPI',
  prePayButtonText: 'Repay',
  prePayButtonColor: '#0284c7',

  showInitScreen: false,
  initDurationMs: 1800,
  initTitle: 'Payment Initialization',
  initSubtitle: 'Securing encrypted UPI gateway connection...',
  initAccentColor: '#2563eb',
  initSteps: [
    'Detecting payment environment',
    'Fetching available channels...',
    'Verifying account security',
    'Preparing payment information',
  ],
};

export interface BrandPagePreset {
  key: 'vardan_funds' | 'samvit_classic' | 'minimal_express';
  name: string;
  badge: string;
  description: string;
  suggestedBrandColors: {
    primaryColor: string;
    secondaryColor: string;
    backgroundColor: string;
    buttonColor: string;
  };
  config: BrandPageConfig;
}

export const BRAND_PAGE_PRESETS: BrandPagePreset[] = [
  {
    key: 'vardan_funds',
    name: 'VardanFunds Loan Style (Recording Match)',
    badge: 'Video Match',
    description:
      'Purple gradient header, Overdue pill, detailed Loan Breakdown rows, dual Repayment + Discount Repayment CTA (95% Choices), slide-up Pre-Pay Drawer & 4-step Init Loader.',
    suggestedBrandColors: {
      primaryColor: '#6d28d9',
      secondaryColor: '#9333ea',
      backgroundColor: '#f5f6fa',
      buttonColor: '#7c3aed',
    },
    config: {
      ...DEFAULT_BRAND_PAGE_CONFIG,
      renderMode: 'visual_builder',
      presetKey: 'vardan_funds',
      headerStyle: 'gradient_rounded',
      headerGradientFrom: '#6d28d9',
      headerGradientTo: '#9333ea',
      cardRadius: 'rounded-2xl',
      showHeaderLogo: true,
      logoContainerStyle: 'square_rounded',
      headerSubtitle: '',
      showMaskedMobile: true,
      mobilePrefixLabel: 'Mobile Number:',
      payableAmountLabel: 'Payable Amount',
      dueDateLabel: 'Repayment Date',
      currencySymbol: '₹',
      showDecimals: false,
      orderNoPrefix: 'Order NO.',
      statusBadgeText: 'Overdue',
      statusBadgeStyle: 'red_outline',
      gridDividerStyle: 'dashed',
      showDetailsCard: true,
      detailsCardTitle: 'Loan Details',
      showLoanAmount: true,
      loanAmountLabel: 'Loan Amount',
      showDisbursedAmount: true,
      disbursedAmountLabel: 'Disbursed Amount',
      showLoanTerm: true,
      loanTermLabel: 'Loan Term',
      defaultLoanTerm: '7 Days',
      showInterest: true,
      interestLabel: 'Interest',
      showOverdueFee: true,
      overdueFeeLabel: 'Overdue Fee',
      showCustomerName: true,
      customerNameLabel: 'Customer Name',
      showPan: true,
      panLabel: 'PAN Number',
      showBankAccount: true,
      bankAccountLabel: 'Bank Account',
      showExecutive: true,
      executiveLabel: 'Executive Name',
      showOrderSummaryRow: false,
      showTotalPayableRow: false,
      showConsentLine: true,
      consentPrefixText: "I have read and agreed to {{brand.name}}'s",
      sanctionLinkText: 'Sanction Letter',
      contractLinkText: 'Loan Service Contract',
      ctaLayout: 'dual_split',
      secondaryButtonText: 'Repayment',
      secondaryButtonBg: '#ede9fe',
      secondaryButtonTextColor: '#6d28d9',
      primaryButtonText: 'Discount Repayment',
      primaryButtonGradientFrom: '#7c3aed',
      primaryButtonGradientTo: '#9333ea',
      showHotBadge: true,
      hotBadgeText: '95% Choices',
      showPromoNote: true,
      promoNoteText: 'Repay from APP will help you to get Higher Limit',
      showEncryptedFooter: true,
      showPrePaySheet: true,
      prePayTitle: 'Pay to {{brand.name}}',
      showWalletRow: true,
      walletLabel: 'Wallet',
      walletBalanceText: '-₹0',
      walletAvailableText: 'Available balance: ₹0',
      showWalletShortfallAlert: true,
      walletShortfallText:
        'Insufficient wallet balance, pay another {{currency}}{{amount}} via UPI to complete your order.',
      upiOptionLabel: 'UPI',
      prePayButtonText: 'Repay',
      prePayButtonColor: '#0284c7',
      showInitScreen: true,
      initDurationMs: 1800,
      initTitle: 'Payment Initialization',
      initSubtitle: 'Preparing verified payment channel...',
      initAccentColor: '#2563eb',
      initSteps: [
        'Detecting payment environment',
        'Fetching available channels...',
        'Verifying account security',
        'Preparing payment information',
      ],
    },
  },
  {
    key: 'samvit_classic',
    name: 'Samvit Classic Fintech',
    badge: 'Standard',
    description:
      'Clean teal/indigo header pill, KYC & Loan Summary card, single full-width PAY NOW button that routes straight into payment.',
    suggestedBrandColors: {
      primaryColor: '#0f766e',
      secondaryColor: '#0d9488',
      backgroundColor: '#f0fdfa',
      buttonColor: '#0f766e',
    },
    config: {
      ...DEFAULT_BRAND_PAGE_CONFIG,
      presetKey: 'samvit_classic',
    },
  },
  {
    key: 'minimal_express',
    name: 'Minimal Express Pay',
    badge: 'Fast Checkout',
    description:
      'Ultra-clean compact single summary card with optional 4-step secure initialization loader before UPI cashier.',
    suggestedBrandColors: {
      primaryColor: '#1d4ed8',
      secondaryColor: '#2563eb',
      backgroundColor: '#f8fafc',
      buttonColor: '#2563eb',
    },
    config: {
      ...DEFAULT_BRAND_PAGE_CONFIG,
      renderMode: 'visual_builder',
      presetKey: 'minimal_express',
      headerStyle: 'minimal_white',
      headerGradientFrom: '#1d4ed8',
      headerGradientTo: '#2563eb',
      cardRadius: 'rounded-2xl',
      logoContainerStyle: 'square_rounded',
      payableAmountLabel: 'Total Due',
      dueDateLabel: 'Repay By',
      statusBadgeText: 'Due Today',
      statusBadgeStyle: 'amber_solid',
      showDetailsCard: false,
      ctaLayout: 'single',
      primaryButtonText: 'Proceed to Secure UPI',
      primaryButtonGradientFrom: '#1d4ed8',
      primaryButtonGradientTo: '#2563eb',
      showPromoNote: false,
      showPrePaySheet: false,
      showInitScreen: true,
      initDurationMs: 1400,
    },
  },
];

export function interpolateBrandText(
  template: string | undefined,
  vars: {
    brandName?: string;
    amount?: string;
    currency?: string;
    customerName?: string;
    customerMobile?: string;
    orderNo?: string;
  }
): string {
  if (!template) return '';
  return template
    .replace(/\{\{\s*brand\.name\s*\}\}/gi, vars.brandName || 'Lender')
    .replace(/\{\{\s*currency\s*\}\}/gi, vars.currency || '₹')
    .replace(/\{\{\s*amount\s*\}\}/gi, vars.amount || '0')
    .replace(/\{\{\s*customer\.name\s*\}\}/gi, vars.customerName || 'Customer')
    .replace(/\{\{\s*customer\.mobile\s*\}\}/gi, vars.customerMobile || '')
    .replace(/\{\{\s*order\.no\s*\}\}/gi, vars.orderNo || '');
}
