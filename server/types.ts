/**
 * Core domain types and interfaces for the payment platform
 */

export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'manager'
  | 'link_creator'
  | 'template_designer'
  | 'operator'
  | 'read_only';

export interface NoticeTemplate {
  id: string;
  name: string;
  description: string;
  content: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUser {
  id: string;
  username: string;
  email: string;
  passwordHash: string; // bcrypt or sha256-salt
  salt: string;
  name: string;
  role: UserRole;
  permissions?: string[];
  isActive: boolean;
  twoFactorEnabled: boolean;
  twoFactorRequired?: boolean;
  twoFactorSecret?: string;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  fullName: string;
  mobile: string;
  email: string;
  panNumber?: string;
  bankAccount?: string;
  executiveName?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  externalReference?: string;
  businessReference?: string;
  notes?: string;
  createdByAdminId?: string;
  createdByName?: string;
  createdByUsername?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BrandPageConfig {
  renderMode?: 'visual_builder' | 'custom_html';
  presetKey?: 'vardan_funds' | 'samvit_classic' | 'minimal_express' | 'custom';

  // Header Card
  headerStyle?: 'gradient_rounded' | 'solid_banner' | 'minimal_white';
  headerGradientFrom?: string;
  headerGradientTo?: string;
  cardRadius?: 'rounded-xl' | 'rounded-2xl' | 'rounded-3xl';
  showHeaderLogo?: boolean;
  logoContainerStyle?: 'square_rounded' | 'pill_glass' | 'clean_inline';
  headerSubtitle?: string;
  showMaskedMobile?: boolean;
  mobilePrefixLabel?: string;

  // Amount & Due Date Card
  payableAmountLabel?: string;
  dueDateLabel?: string;
  currencySymbol?: string;
  showDecimals?: boolean;
  orderNoPrefix?: string;
  statusBadgeText?: string;
  statusBadgeStyle?: 'red_outline' | 'blue_soft' | 'amber_solid' | 'emerald_soft' | 'hidden';
  gridDividerStyle?: 'dashed' | 'solid';

  // Loan / KYC Details Card
  showDetailsCard?: boolean;
  detailsCardTitle?: string;
  showLoanAmount?: boolean;
  loanAmountLabel?: string;
  showDisbursedAmount?: boolean;
  disbursedAmountLabel?: string;
  showLoanTerm?: boolean;
  loanTermLabel?: string;
  defaultLoanTerm?: string;
  showInterest?: boolean;
  interestLabel?: string;
  showOverdueFee?: boolean;
  overdueFeeLabel?: string;
  showCustomerName?: boolean;
  customerNameLabel?: string;
  showPan?: boolean;
  panLabel?: string;
  showBankAccount?: boolean;
  bankAccountLabel?: string;
  showExecutive?: boolean;
  executiveLabel?: string;
  showOrderSummaryRow?: boolean;
  showTotalPayableRow?: boolean;

  // Legal Consent & Modals
  showConsentLine?: boolean;
  consentPrefixText?: string;
  sanctionLinkText?: string;
  contractLinkText?: string;
  sanctionModalBody?: string;
  contractModalBody?: string;

  // CTA Buttons & Promo Footer
  ctaLayout?: 'dual_split' | 'single';
  secondaryButtonText?: string;
  secondaryButtonBg?: string;
  secondaryButtonTextColor?: string;
  primaryButtonText?: string;
  primaryButtonGradientFrom?: string;
  primaryButtonGradientTo?: string;
  showHotBadge?: boolean;
  hotBadgeText?: string;
  showPromoNote?: boolean;
  promoNoteText?: string;
  showEncryptedFooter?: boolean;

  // Screen 2: Pre-Payment Drawer
  showPrePaySheet?: boolean;
  prePayTitle?: string;
  showWalletRow?: boolean;
  walletLabel?: string;
  walletBalanceText?: string;
  walletAvailableText?: string;
  showWalletShortfallAlert?: boolean;
  walletShortfallText?: string;
  upiOptionLabel?: string;
  prePayButtonText?: string;
  prePayButtonColor?: string;

  // Screen 3: Payment Initialization Stepper
  showInitScreen?: boolean;
  initDurationMs?: number;
  initTitle?: string;
  initSubtitle?: string;
  initAccentColor?: string;
  initSteps?: string[];
}

export interface Brand {
  id: string;
  name: string;
  slug: string; // e.g. "samvit" -> /samvit/PAY...
  logoUrl: string;
  primaryColor: string; // hex, e.g. "#6366f1"
  secondaryColor: string; // hex, e.g. "#818cf8"
  backgroundColor: string; // hex, e.g. "#f3f4f6"
  buttonColor: string; // hex
  buttonText?: string; // e.g. "PAY NOW"
  successTitle?: string;
  successMessage?: string;
  pendingTitle?: string;
  pendingMessage?: string;
  failedTitle?: string;
  failedMessage?: string;
  supportEmail: string;
  supportPhone: string;
  isActive: boolean;
  currentTemplateId: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImageUrl?: string;
  customDomain?: string;
  pageConfig?: BrandPageConfig;
  createdAt: string;
  updatedAt: string;
}

export interface TemplateVersion {
  id: string;
  templateId: string;
  versionNumber: number;
  htmlContent: string;
  changeNotes: string;
  createdAt: string;
  createdBy: string;
}

export interface BrandTemplate {
  id: string;
  brandId: string;
  name: string;
  htmlContent: string; // customizable template with dynamic variables
  status: 'draft' | 'published';
  activeVersionId: string;
  createdAt: string;
  updatedAt: string;
}

export type PaymentStatus =
  | 'CREATED'
  | 'PENDING'
  | 'PROCESSING'
  | 'PARTIALLY_PAID'
  | 'SUCCESS'
  | 'FAILED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'REVIEW_REQUIRED';

export interface InstallmentEntry {
  id: string;
  amount: number;
  amountFormatted: string;
  utrOrRef?: string;
  gatewayOrderNo?: string;
  method: 'manual_upi' | 'gateway' | 'admin_manual';
  status: 'SUCCESS' | 'PENDING' | 'REJECTED';
  paidAt: string;
  note?: string;
  recordedBy?: string;
  screenshotsCount?: number;
  upiId?: string;
}

export interface SettlementMeta {
  originalLoanAmount: number;
  settlementAmount: number;
  waiverAmount: number;
  waiverPercent: number;
  officerName?: string;
  approvalRef?: string;
  validUntil?: string;
  terms?: string;
  approvedAt?: string;
}

export interface MultiUpiPoolItem {
  id: string;
  label?: string;
  upiId: string;
  payeeName?: string;
  qrMode?: 'inherit' | 'dynamic_upi' | 'custom_image' | 'both';
  customQrImageUrl?: string;
  dailyLimit: number; // 0 = unlimited
  dailyUsedAmount?: number;
  dailyTxCount?: number;
  lastResetDate?: string; // YYYY-MM-DD
  isActive: boolean;
  priority?: number;
  minAmount?: number;
  maxAmount?: number;
  hourlyTxLimit?: number;
  recentTxTimestamps?: number[];
  cooldownSeconds?: number;
  cooldownUntil?: string;
  brandIds?: string[];
  bankName?: string;
  vpaProvider?: string;
  healthStatus?: 'HEALTHY' | 'COOLING' | 'LIMIT_REACHED' | 'HOURLY_CAPPED' | 'PAUSED';
  hourlyTxCount?: number;
  dailyUsagePercent?: number;
  cooldownRemainingSeconds?: number;
}

export interface ManualScreenshotPart {
  slotIndex: number;
  expectedAmount?: number;
  label?: string;
  dataUrl: string;
  fileName?: string;
  utrNumber?: string;
}

export interface ManualSubmission {
  id: string;
  utrNumber: string;
  screenshotDataUrl?: string;
  screenshotHash?: string;
  screenshots?: ManualScreenshotPart[];
  paymentMethodChoice?: 'upi_single' | 'qr_gallery_split';
  payerNote?: string;
  amountPaid?: string;
  baseAmount?: number;
  convenienceFeeAmount?: number;
  assignedUpiId?: string;
  assignedPoolItemId?: string;
  assignedUpiLabel?: string;
  autoMatchedByBankSync?: boolean;
  validationFlags?: string[];
  submittedAt: string;
  submittedIp?: string;
  status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNote?: string;
}

export interface ManualGatewayConfig {
  upiId: string;
  upiPayeeName?: string;
  useBrandNameAsPayee?: boolean;
  qrMode: 'dynamic_upi' | 'custom_image' | 'both';
  customQrImageUrl?: string;
  galleryQrLimitEnabled?: boolean;
  galleryQrMaxPerTx?: number;
  galleryQrAllowSingleUpiPay?: boolean;
  galleryQrRequireAllScreenshots?: boolean;
  galleryQrNoticeText?: string;
  multiUpiRotationEnabled?: boolean;
  upiRotationStrategy?: 'round_robin' | 'least_used' | 'priority' | 'time_random' | 'smart_amount_tier';
  upiRotationIntervalMinutes?: number;
  lockUpiOnCheckout?: boolean;
  upiPool?: MultiUpiPoolItem[];
  assignedPoolItemId?: string;
  assignedPoolLabel?: string;
  lastPoolRotationAt?: string;
  nextPoolRotationAt?: string;
  uniquePaisaEnabled?: boolean;
  uniquePaisaMode?: 'add_random' | 'deterministic_link';
  utrValidationMode?: 'strict_12_digit' | 'alphanumeric_min8' | 'flexible_min4';
  blockDuplicateUtrPending?: boolean;
  blockDuplicateScreenshotHash?: boolean;
  maxProofAttemptsPerLink?: number;
  convenienceFeeEnabled?: boolean;
  convenienceFeeType?: 'flat' | 'percent';
  convenienceFeeValue?: number;
  convenienceFeeLabel?: string;
  redirectOnApproveUrl?: string;
  redirectDelaySeconds?: number;
  methodTabsEnabled?: boolean;
  showNeedHelpWhatsapp?: boolean;
  helpWhatsappLabel?: string;
  autoPollStatusSeconds?: number;
  showUpiApps?: boolean;
  showBankDetails?: boolean;
  bankHolderName?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
  directOpen?: boolean;
  useBrandTheme?: boolean;
  customPrimaryColor?: string;
  customSecondaryColor?: string;
  customBackgroundColor?: string;
  customButtonColor?: string;
  presetKey?: 'cashier_pro' | 'split_qr_pro' | 'compact_express' | 'custom';
  layoutStyle?: 'split' | 'centered' | 'cashier_pro';
  headerStyle?: 'brand_banner' | 'centered_clock_amount';
  timerFormat?: 'spaced' | 'compact';
  upiAppsTitle?: string;
  enabledUpiApps?: Array<'paytm' | 'phonepe' | 'gpay' | 'bhim' | 'any_upi'>;
  upiAppsColumns?: 2 | 4;
  showRecommendedBadge?: boolean;
  recommendedBadgeText?: string;
  upiFieldLabel?: string;
  upiCopyButtonText?: string;
  upiWarningText?: string;
  qrPlacement?: 'top_card' | 'collapsible_toggle' | 'below_upi' | 'hidden';
  qrToggleButtonText?: string;
  screenshotMode?: 'required' | 'optional' | 'hidden';
  utrPrefixTag?: string;
  instructionsStyle?: 'numbered_badge' | 'red_bold_text' | 'clean_bullets';
  showNoticeCard?: boolean;
  noticeTitle?: string;
  noticeItems?: string[];
  showBrandLogo?: boolean;
  showBrandName?: boolean;
  showAmount?: boolean;
  showCustomerName?: boolean;
  showCustomerMobile?: boolean;
  showOrderNumber?: boolean;
  showLoanOrderNumber?: boolean;
  showRepaymentDate?: boolean;
  showPanNumber?: boolean;
  showCustomerBankAccount?: boolean;
  showExecutiveName?: boolean;
  showBrandSupport?: boolean;
  pageTitle?: string;
  pageSubtitle?: string;
  qrSectionTitle?: string;
  upiSectionTitle?: string;
  customNoticeBanner?: string;
  instructionsTitle?: string;
  instructions?: string[];
  proofSectionTitle?: string;
  utrRequired?: boolean;
  utrLabel?: string;
  utrPlaceholder?: string;
  screenshotRequired?: boolean;
  screenshotLabel?: string;
  payerUpiFieldEnabled?: boolean;
  payerUpiLabel?: string;
  submitButtonText?: string;
  pendingReviewTitle?: string;
  pendingReviewMessage?: string;
  countdownEnabled?: boolean;
  countdownMinutes?: number;
  footerText?: string;
}

export interface PaymentLink {
  id: string;
  token: string; // Cryptographically random, e.g. "PAY8F72K9"
  customerId: string;
  brandId: string;
  gatewayAccountId: string;
  activeFallbackGatewayId?: string;
  templateVersionId?: string;
  merchantOrderNo: string; // e.g. "ORD-1718000000000-XYZ"
  amount: number; // e.g. 500.00 (for settlement links, this equals settlementAmount)
  amountFormatted: string; // "500.00"
  currency: 'INR';
  description: string;
  externalReference?: string;
  panNumber?: string;
  bankAccount?: string;
  executiveName?: string;
  loanOrderNumber?: string;
  repaymentDate?: string;
  loanAmount?: number;
  disbursedAmount?: number;
  loanTerm?: string;
  interestAmount?: number;
  overdueFeeAmount?: number;
  itemBreakdownJson?: string;
  // Loan Settlement & Partial Installment Ledger fields
  linkType?: 'standard' | 'settlement';
  settlementMeta?: SettlementMeta;
  allowPartialPayment?: boolean;
  minPartialAmount?: number;
  paidAmount?: number;
  remainingAmount?: number;
  activePayAmount?: number;
  exactPayableAmount?: number;
  convenienceFeeAmount?: number;
  uniquePaisaOffset?: number;
  assignedUpiId?: string;
  assignedPoolItemId?: string;
  assignedUpiLabel?: string;
  shortCode?: string;
  dueDate?: string;
  dpdWaived?: boolean;
  dpdOverrideDays?: number;
  upiHistory?: UpiRotationEvent[];
  installments?: InstallmentEntry[];
  status: PaymentStatus;
  isEnabled: boolean;
  expiresAt: string; // ISO 8601
  createdAt: string;
  updatedAt: string;
  paidAt?: string | null;
  gatewayOrderNo?: string | null;
  gatewayPayUrl?: string | null;
  ogTitle?: string;
  ogDescription?: string;
  ogImageUrl?: string;
  ogImage?: string;
  viewCount?: number;
  lastViewedAt?: string;
  clickCount?: number;
  lastClickedAt?: string;
  visitorEvents?: any[];
  currentGatewayMchOrderNo?: string;
  orderAttempts?: any[];
  manualSubmission?: ManualSubmission;
  manualSubmissionHistory?: ManualSubmission[];
  crmIdempotencyKey?: string;
  crmConnectorId?: string;
  createdByAdminId: string;
  createdByName?: string;
  createdByUsername?: string;
}

export interface GatewayAccount {
  id: string;
  name: string; // e.g. "Eagle Pay Production", "Manual UPI Gateway"
  adapter: 'eaglepay' | 'mock' | 'razorpay' | 'cashfree' | 'payu' | 'manual';
  mchId: string;
  mchKey: string; // secret key for payin signing
  baseUrl: string; // https://xgxbscfgfhtiizzxipog.supabase.co/functions/v1
  isSandbox: boolean;
  tradeType: string; // "INRUPI"
  notifyUrl: string;
  returnUrl: string;
  isActive: boolean;
  fallbackGatewayId?: string;
  extraConfig?: {
    manualConfig?: ManualGatewayConfig;
    [key: string]: any;
  };
  lastTestedAt?: string | null;
  lastTestStatus?: 'SUCCESS' | 'FAILED' | null;
  createdAt: string;
  updatedAt: string;
}

export interface Transaction {
  id: string;
  paymentLinkId: string;
  merchantOrderNo: string;
  gatewayOrderNo?: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  gatewayResponseRaw?: string;
  gatewayErrorCode?: string;
  gatewayErrorMessage?: string;
  callbackReceivedAt?: string;
  reconciledAt?: string;
  createdAt: string;
}

export interface PaymentStatusHistory {
  id: string;
  paymentLinkId: string;
  previousStatus: PaymentStatus;
  newStatus: PaymentStatus;
  source: 'INITIAL' | 'CHECKOUT_START' | 'GATEWAY_RESPONSE' | 'WEBHOOK' | 'MANUAL_RECHECK' | 'CRON_RECONCILE' | 'ADMIN_OVERRIDE';
  reason?: string;
  actor?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface WebhookLog {
  id: string;
  sourceGateway: string;
  endpoint: string;
  payload: Record<string, unknown>;
  rawBody: string;
  signatureReceived: string;
  signatureCalculated: string;
  isSignatureValid: boolean;
  processingStatus: 'SUCCESS' | 'FAILED' | 'IGNORED_DUPLICATE' | 'SIGNATURE_MISMATCH' | 'ORDER_NOT_FOUND';
  merchantOrderNo?: string;
  responseSent: string;
  httpStatusCode: number;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  adminId: string;
  adminUsername: string;
  action: string;
  entityType:
    | 'CUSTOMER'
    | 'PAYMENT_LINK'
    | 'BRAND'
    | 'TEMPLATE'
    | 'GATEWAY'
    | 'AUTH'
    | 'SYSTEM'
    | 'TEAM'
    | 'NOTICE_TEMPLATE'
    | 'CRM_INTEGRATION';
  entityId?: string;
  details: string;
  ipAddress?: string;
  userAgent?: string;
  createdAt: string;
}

export interface HomePageRecoveryStep {
  title: string;
  description: string;
}

export interface HomePageConfig {
  companyName: string;
  tagline: string;
  heroEyebrow: string;
  heroHeadline: string;
  heroSubheadline: string;
  aboutTitle: string;
  aboutDescription: string;
  paydayLoansTitle: string;
  paydayLoansSummary: string;
  paydayLoansPoints: string[];
  microLoansTitle: string;
  microLoansSummary: string;
  microLoansPoints: string[];
  recoveryTitle: string;
  recoverySubtitle: string;
  recoverySteps: HomePageRecoveryStep[];
  complianceNotice: string;
  contactEmail: string;
  contactPhone: string;
  officeAddress: string;
  workingHours: string;
  footerCopyright: string;
  accentColor: string;
}

export interface UpiRotationEvent {
  id: string;
  timestamp: string;
  event:
    | 'checkout_init'
    | 'time_random_rotate'
    | 'round_robin_rotate'
    | 'daily_limit_failover'
    | 'manual_rotate'
    | 'proof_submitted'
    | 'proof_approved';
  previousUpiId?: string;
  newUpiId: string;
  poolLabel?: string;
  poolItemId?: string;
  qrMode?: string;
  amount?: number;
  reason?: string;
}

export interface RiskSignal {
  code: string;
  title: string;
  detail: string;
  severity: 'low' | 'medium' | 'high';
}

export interface RiskAssessment {
  score: number;
  level: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  reasons: RiskSignal[];
}

export interface DpdLateFeeSlab {
  minDay: number;
  maxDay: number;
  feePerDay: number;
}

export interface DpdLateFeeConfig {
  enabled: boolean;
  graceDays: number;
  feeType: 'flat_per_day' | 'percent_per_day' | 'tiered_slabs';
  feeRate: number;
  maxCapPercent: number;
  autoApplyToCheckout: boolean;
  feeLabel: string;
  slabs?: DpdLateFeeSlab[];
}

export type CheckoutLanguage = 'en' | 'hi' | 'hinglish' | 'mr' | 'ta';

export interface LanguageConfig {
  defaultLanguage: CheckoutLanguage;
  allowCustomerSwitch: boolean;
  enabledLanguages: CheckoutLanguage[];
}

export interface NocDesignerConfig {
  receiptTitle: string;
  nocTitle: string;
  subHeader: string;
  nocBodyTemplate: string;
  termsFooter: string;
  stampStyle: 'circular_seal' | 'rectangular_approved' | 'double_ring_paid' | 'custom_image' | 'none';
  stampLabel: string;
  customStampImageUrl?: string;
  signatureTitle: string;
  authorizedSignatoryName: string;
  customSignatureImageUrl?: string;
  borderStyle: 'classic_legal' | 'modern_minimal' | 'executive_double';
  accentColor: string;
  watermarkText?: string;
}

export interface CustomDomainEntry {
  id: string;
  domain: string;
  brandId?: string;
  isPrimary: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface TelegramBotConfig {
  enabled: boolean;
  botToken?: string;
  botTokenMasked?: string;
  hasBotToken?: boolean;
  botUsername?: string;
  chatIds: string[];
  webhookSecret?: string;
  allowInlineApproval: boolean;
  events: {
    link_created: boolean;
    proof_submitted: boolean;
    payment_approved: boolean;
    payment_rejected: boolean;
    ots_settled: boolean;
    risk_alert: boolean;
    executive_behind_target: boolean;
    daily_digest: boolean;
  };
}

export interface BackupConfig {
  autoSchedule: 'off' | 'every_6h' | 'every_12h' | 'daily';
  retentionCount: number;
  encryptBackups: boolean;
  lastScheduledBackupAt?: string;
}

export interface BackupSnapshotMeta {
  id: string;
  filename: string;
  createdAt: string;
  sizeBytes: number;
  encrypted: boolean;
  linksCount: number;
  customersCount: number;
  trigger: 'scheduled' | 'manual';
}

export interface WhatsAppAccount {
  id: string;
  label: string;
  phoneNumber?: string;
  jid?: string;
  status: 'DISCONNECTED' | 'QR_READY' | 'CONNECTING' | 'CONNECTED' | 'BLOCKED_RISK';
  qrDataUrl?: string;
  pairingCode?: string;
  pairingPhone?: string;
  lastQrAt?: string;
  dailyLimit: number;
  cooldownSeconds: number;
  burstLimitCount: number;
  burstCooldownMinutes: number;
  sentTimestamps24h: number[];
  lastSentAt?: string;
  lastError?: string;
  assignedAdminIds?: string[];
  isDefault?: boolean;
  totalSentAllTime: number;
  totalReceivedAllTime: number;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsAppChatMessage {
  id: string;
  waMessageId?: string;
  waAccountId: string;
  waAccountLabel: string;
  remoteJid: string;
  remotePhone: string;
  remoteName?: string;
  customerId?: string;
  linkToken?: string;
  direction: 'outbound' | 'inbound';
  body: string;
  templateUsed?: string;
  isInternalNote?: boolean;
  isAutoReply?: boolean;
  mediaType?: 'image' | 'document';
  mediaDataUrl?: string;
  fileName?: string;
  status: 'SENT' | 'DELIVERED' | 'FAILED' | 'RECEIVED';
  errorMessage?: string;
  sentByAdminUsername?: string;
  timestamp: string;
}

export interface WhatsAppThreadMeta {
  threadKey: string;
  status: 'open' | 'resolved' | 'pending_payment';
  labels: string[];
  unreadCount: number;
  starred?: boolean;
  assignedAdminId?: string;
  assignedAdminName?: string;
  ptpDate?: string;
  ptpAmount?: number;
  ptpNote?: string;
  lastReadAt?: string;
  updatedAt: string;
}

export interface WhatsAppQuickReply {
  id: string;
  shortcut: string;
  title: string;
  category: 'payment' | 'followup' | 'settlement' | 'noc' | 'support';
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsAppAutoRule {
  id: string;
  name: string;
  enabled: boolean;
  triggerType: 'first_message' | 'keyword' | 'payment_query';
  keywords: string[];
  matchMode: 'contains' | 'exact';
  replyTemplate: string;
  attachActivePaymentLink: boolean;
  cooldownMinutes: number;
  hitCount: number;
  lastTriggeredAt?: string;
  recentContacts?: Record<string, number>;
}

export interface WhatsAppCampaignTargetResult {
  phone: string;
  customerName?: string;
  linkToken?: string;
  status: 'SENT' | 'FAILED' | 'SKIPPED';
  waAccountLabel?: string;
  error?: string;
  timestamp: string;
}

export interface WhatsAppCampaignRecord {
  id: string;
  name: string;
  createdAt: string;
  createdBy: string;
  status: 'RUNNING' | 'COMPLETED' | 'STOPPED';
  totalTargets: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
  autoRotatePool: boolean;
  results: WhatsAppCampaignTargetResult[];
}

export interface FeatureFlagsConfig {
  partialPaymentsEnabled: boolean;
  settlementModeEnabled: boolean;
  multiUpiRotationEnabled: boolean;
  alertsAutomationEnabled: boolean;
  bankUtrAutoMatchEnabled: boolean;
  printableReceiptsEnabled: boolean;
  executiveLeaderboardEnabled: boolean;
  manualGatewayGlobalEnabled: boolean;
  dpdLateFeeEnabled: boolean;
  multiLanguageCheckoutEnabled: boolean;
  riskScoringEnabled: boolean;
  silentTelemetryEnabled: boolean;
  shortLinksEnabled: boolean;
  telegramBotEnabled: boolean;
  whatsappWebCrmEnabled: boolean;
  autoBackupsEnabled: boolean;
}

export type AlertEventKey =
  | 'link_created'
  | 'payment_reminder'
  | 'partial_payment'
  | 'proof_submitted'
  | 'payment_approved'
  | 'payment_rejected'
  | 'settlement_closed';

export interface AlertsConfig {
  webhookUrl?: string;
  whatsappCountryCode?: string;
  events: Record<AlertEventKey, boolean>;
  templates: Record<AlertEventKey, string>;
}

export interface AlertLogEntry {
  id: string;
  event: AlertEventKey;
  mode?: 'auto' | 'manual_whatsapp' | 'manual_sms' | 'manual_copy';
  linkId?: string;
  token?: string;
  customerName?: string;
  customerMobile?: string;
  amountFormatted?: string;
  message: string;
  whatsappUrl?: string;
  webhookDispatched?: boolean;
  webhookStatusCode?: number;
  webhookError?: string;
  createdAt: string;
}

export interface BankAlertSyncRecord {
  id: string;
  rawText: string;
  extractedAmount?: number;
  extractedUtr?: string;
  matchedLinkId?: string;
  matchedToken?: string;
  outcome: 'AUTO_APPROVED' | 'MATCHED_REVIEW' | 'ALREADY_PAID' | 'NO_MATCH' | 'INVALID_FORMAT';
  details: string;
  source: 'webhook' | 'admin_batch';
  createdAt: string;
}

export interface ExecutiveLeaderboardConfig {
  defaultCommissionPercent: number;
  defaultMonthlyTarget: number;
  defaultDailyTarget: number;
  defaultWeeklyLinksTarget: number;
  minRecoveryPercent: number;
  pressureAlertThresholdPercent: number;
  executiveOverrides: Record<
    string,
    {
      commissionPercent?: number;
      monthlyTarget?: number;
      dailyTarget?: number;
      weeklyLinksTarget?: number;
    }
  >;
}

export interface SystemSettings {
  siteName: string;
  siteUrl: string;
  defaultCurrency: string;
  defaultExpiryHours: number;
  supportEmail: string;
  maintenanceMode: boolean;
  webhookSecretKey?: string;
  allowManualStatusOverride: boolean;
  reconciliationCronIntervalMinutes: number;
  // Security & 2FA
  enforceTwoFactorAllAdmins?: boolean;
  superBypassKey?: string;
  // Data Retention Policies (days)
  retentionAuditLogsDays?: number; // default: 60
  retentionCustomersDays?: number; // default: 60
  retentionPaymentLinksDays?: number; // default: 90
  autoPruneEnabled?: boolean;
  lastPrunedAt?: string;
  // Default Social & WhatsApp Preview
  defaultOgTitle?: string;
  defaultOgDescription?: string;
  defaultOgImageUrl?: string;
  // Public Loan Recovery Home Page Customization
  homePageConfig?: HomePageConfig;
  // 100% Admin Feature ON/OFF Control & Automation Configs
  featureFlags?: FeatureFlagsConfig;
  alertsConfig?: AlertsConfig;
  autoApproveBankUtrMatch?: boolean;
  executiveConfig?: ExecutiveLeaderboardConfig;
  dpdConfig?: DpdLateFeeConfig;
  languageConfig?: LanguageConfig;
  nocDesignerConfig?: NocDesignerConfig;
  customDomains?: CustomDomainEntry[];
  telegramConfig?: TelegramBotConfig;
  backupConfig?: BackupConfig;
}

export type CrmApiScope =
  | 'links:create'
  | 'links:read'
  | 'links:update'
  | 'links:toggle'
  | 'whatsapp:send';

export interface CrmApiConnector {
  id: string;
  name: string;
  crmType: 'loanpulse' | 'custom';
  keyPrefix: string;
  keyMasked: string;
  keyHash: string;
  scopes: CrmApiScope[];
  defaultBrandId?: string;
  defaultGatewayAccountId?: string;
  webhookUrl?: string;
  webhookSecret?: string;
  webhookSecretMasked?: string;
  webhookEvents: AlertEventKey[];
  allowedOrigins?: string[];
  isActive: boolean;
  requestCount: number;
  lastUsedAt?: string;
  lastWebhookAt?: string;
  lastWebhookStatus?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CrmWebhookDeliveryLog {
  id: string;
  connectorId: string;
  connectorName: string;
  event: AlertEventKey | 'test_ping';
  linkId?: string;
  token?: string;
  webhookUrl: string;
  payloadSummary: string;
  httpStatus?: number;
  success: boolean;
  error?: string;
  durationMs?: number;
  createdAt: string;
}

export interface CrmApiRequestLog {
  id: string;
  connectorId: string;
  connectorName: string;
  method: string;
  path: string;
  statusCode: number;
  summary: string;
  ipAddress?: string;
  createdAt: string;
}

