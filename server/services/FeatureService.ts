import {
  AlertsConfig,
  BackupConfig,
  CustomDomainEntry,
  DpdLateFeeConfig,
  ExecutiveLeaderboardConfig,
  FeatureFlagsConfig,
  LanguageConfig,
  NocDesignerConfig,
  TelegramBotConfig,
} from '../types.js';
import { Database } from '../db/database.js';

export const DEFAULT_FEATURE_FLAGS: FeatureFlagsConfig = {
  partialPaymentsEnabled: true,
  settlementModeEnabled: true,
  multiUpiRotationEnabled: true,
  alertsAutomationEnabled: true,
  bankUtrAutoMatchEnabled: true,
  printableReceiptsEnabled: true,
  executiveLeaderboardEnabled: true,
  manualGatewayGlobalEnabled: true,
  dpdLateFeeEnabled: true,
  multiLanguageCheckoutEnabled: true,
  riskScoringEnabled: true,
  silentTelemetryEnabled: true,
  shortLinksEnabled: true,
  telegramBotEnabled: true,
  whatsappWebCrmEnabled: true,
  autoBackupsEnabled: true,
};

export const DEFAULT_ALERTS_CONFIG: AlertsConfig = {
  webhookUrl: '',
  whatsappCountryCode: '91',
  events: {
    link_created: true,
    payment_reminder: true,
    partial_payment: true,
    proof_submitted: true,
    payment_approved: true,
    payment_rejected: true,
    settlement_closed: true,
  },
  templates: {
    link_created:
      'Dear {{customerName}}, your payment request of ₹{{amount}} for Order {{orderNo}} ({{brandName}}) is ready. Pay securely here: {{payUrl}}',
    payment_reminder:
      'Friendly Reminder for {{customerName}}: Pending balance of ₹{{remaining}} for Loan/Order {{loanNo}} ({{brandName}}). Please complete payment via {{payUrl}} to keep your account in good standing.',
    partial_payment:
      'Thank you {{customerName}}! Partial payment of ₹{{paidNow}} received for Order {{orderNo}} ({{brandName}}). Total Paid: ₹{{paidTotal}} | Remaining Balance: ₹{{remaining}}. Link: {{payUrl}}',
    proof_submitted:
      'Hi {{customerName}}, we received your UPI proof (UTR: {{utr}}) of ₹{{paidNow}} for Order {{orderNo}} ({{brandName}}). Verification is in progress.',
    payment_approved:
      'Confirmed! Payment of ₹{{paidNow}} verified for {{customerName}} (Order {{orderNo}}, {{brandName}}). Thank you for resolving your account.',
    payment_rejected:
      'Notice for {{customerName}} (Order {{orderNo}}): Submitted payment proof could not be verified ({{reason}}). Please resubmit valid proof at: {{payUrl}}',
    settlement_closed:
      'Official OTS Closure: Congratulations {{customerName}}! Your settlement payment of ₹{{paidTotal}} for Order {{orderNo}} ({{brandName}}) is verified and your ₹{{originalLoanAmount}} loan stands CLOSED (Waiver: ₹{{waiverAmount}}).',
  },
};

export const DEFAULT_EXECUTIVE_CONFIG: ExecutiveLeaderboardConfig = {
  defaultCommissionPercent: 5,
  defaultMonthlyTarget: 100000,
  defaultDailyTarget: 15000,
  defaultWeeklyLinksTarget: 20,
  minRecoveryPercent: 60,
  pressureAlertThresholdPercent: 50,
  executiveOverrides: {},
};

export const DEFAULT_DPD_CONFIG: DpdLateFeeConfig = {
  enabled: true,
  graceDays: 2,
  feeType: 'flat_per_day',
  feeRate: 50,
  maxCapPercent: 30,
  autoApplyToCheckout: false,
  feeLabel: 'Overdue Late Fee (DPD)',
  slabs: [
    { minDay: 1, maxDay: 7, feePerDay: 50 },
    { minDay: 8, maxDay: 30, feePerDay: 100 },
    { minDay: 31, maxDay: 999, feePerDay: 150 },
  ],
};

export const DEFAULT_LANGUAGE_CONFIG: LanguageConfig = {
  defaultLanguage: 'en',
  allowCustomerSwitch: true,
  enabledLanguages: ['en', 'hi', 'hinglish', 'mr', 'ta'],
};

export const DEFAULT_NOC_DESIGNER_CONFIG: NocDesignerConfig = {
  receiptTitle: 'Official Payment Receipt',
  nocTitle: 'No Objection Certificate (OTS Closure)',
  subHeader: 'Verified Loan Account Resolution & Settlement Desk',
  nocBodyTemplate:
    'This certifies that Borrower {{customerName}} (Mobile: {{customerMobile}}, PAN: {{panNumber}}) has completed full One-Time Settlement payment of ₹{{paidAmount}} against Loan Reference {{loanOrderNo}} (Original Principal: ₹{{originalLoanAmount}}, Approved Waiver: ₹{{waiverAmount}}). This account stands CLOSED with No Dues.',
  termsFooter:
    'This is a digitally generated settlement & payment verification document issued by {{brandName}}.',
  stampStyle: 'circular_seal',
  stampLabel: 'PAID & SETTLED',
  customStampImageUrl: '',
  signatureTitle: 'Authorized Settlement Officer',
  authorizedSignatoryName: 'Accounts & Recovery Desk',
  customSignatureImageUrl: '',
  borderStyle: 'executive_double',
  accentColor: '#0f766e',
  watermarkText: 'SETTLED',
};

export const DEFAULT_TELEGRAM_CONFIG: TelegramBotConfig = {
  enabled: false,
  botToken: '',
  botUsername: '',
  chatIds: [],
  webhookSecret: '',
  allowInlineApproval: true,
  events: {
    link_created: false,
    proof_submitted: true,
    payment_approved: true,
    payment_rejected: true,
    ots_settled: true,
    risk_alert: true,
    executive_behind_target: true,
    daily_digest: true,
  },
};

export const DEFAULT_BACKUP_CONFIG: BackupConfig = {
  autoSchedule: 'daily',
  retentionCount: 14,
  encryptBackups: false,
};

export class FeatureService {
  public static getFeatureFlags(): FeatureFlagsConfig {
    const settings = Database.getSystemSettings();
    return {
      ...DEFAULT_FEATURE_FLAGS,
      ...(settings.featureFlags || {}),
    };
  }

  public static getAlertsConfig(): AlertsConfig {
    const settings = Database.getSystemSettings();
    const saved = settings.alertsConfig;
    return {
      webhookUrl: saved?.webhookUrl || DEFAULT_ALERTS_CONFIG.webhookUrl,
      whatsappCountryCode: saved?.whatsappCountryCode || DEFAULT_ALERTS_CONFIG.whatsappCountryCode,
      events: {
        ...DEFAULT_ALERTS_CONFIG.events,
        ...(saved?.events || {}),
      },
      templates: {
        ...DEFAULT_ALERTS_CONFIG.templates,
        ...(saved?.templates || {}),
      },
    };
  }

  public static getExecutiveConfig(): ExecutiveLeaderboardConfig {
    const settings = Database.getSystemSettings();
    const saved = settings.executiveConfig;
    return {
      defaultCommissionPercent:
        saved?.defaultCommissionPercent ?? DEFAULT_EXECUTIVE_CONFIG.defaultCommissionPercent,
      defaultMonthlyTarget:
        saved?.defaultMonthlyTarget ?? DEFAULT_EXECUTIVE_CONFIG.defaultMonthlyTarget,
      defaultDailyTarget:
        saved?.defaultDailyTarget ?? DEFAULT_EXECUTIVE_CONFIG.defaultDailyTarget,
      defaultWeeklyLinksTarget:
        saved?.defaultWeeklyLinksTarget ?? DEFAULT_EXECUTIVE_CONFIG.defaultWeeklyLinksTarget,
      minRecoveryPercent:
        saved?.minRecoveryPercent ?? DEFAULT_EXECUTIVE_CONFIG.minRecoveryPercent,
      pressureAlertThresholdPercent:
        saved?.pressureAlertThresholdPercent ?? DEFAULT_EXECUTIVE_CONFIG.pressureAlertThresholdPercent,
      executiveOverrides: {
        ...(saved?.executiveOverrides || {}),
      },
    };
  }

  public static getDpdConfig(): DpdLateFeeConfig {
    const settings = Database.getSystemSettings();
    const saved = settings.dpdConfig;
    return {
      ...DEFAULT_DPD_CONFIG,
      ...(saved || {}),
      slabs: Array.isArray(saved?.slabs) && saved.slabs.length > 0 ? saved.slabs : DEFAULT_DPD_CONFIG.slabs,
    };
  }

  public static getLanguageConfig(): LanguageConfig {
    const settings = Database.getSystemSettings();
    const saved = settings.languageConfig;
    return {
      defaultLanguage: saved?.defaultLanguage || DEFAULT_LANGUAGE_CONFIG.defaultLanguage,
      allowCustomerSwitch: saved?.allowCustomerSwitch ?? DEFAULT_LANGUAGE_CONFIG.allowCustomerSwitch,
      enabledLanguages:
        Array.isArray(saved?.enabledLanguages) && saved.enabledLanguages.length > 0
          ? saved.enabledLanguages
          : [...DEFAULT_LANGUAGE_CONFIG.enabledLanguages],
    };
  }

  public static getNocDesignerConfig(): NocDesignerConfig {
    const settings = Database.getSystemSettings();
    return {
      ...DEFAULT_NOC_DESIGNER_CONFIG,
      ...(settings.nocDesignerConfig || {}),
    };
  }

  public static getCustomDomains(): CustomDomainEntry[] {
    const settings = Database.getSystemSettings();
    return Array.isArray(settings.customDomains) ? settings.customDomains : [];
  }

  public static getTelegramConfig(includeToken = false): TelegramBotConfig {
    const settings = Database.getSystemSettings();
    const saved = settings.telegramConfig;
    const rawToken = saved?.botToken || '';
    const merged: TelegramBotConfig = {
      ...DEFAULT_TELEGRAM_CONFIG,
      ...(saved || {}),
      chatIds: Array.isArray(saved?.chatIds) ? saved.chatIds : [],
      events: {
        ...DEFAULT_TELEGRAM_CONFIG.events,
        ...(saved?.events || {}),
      },
    };
    if (!includeToken) {
      return {
        ...merged,
        botToken: undefined,
        botTokenMasked: rawToken
          ? rawToken.length > 10
            ? `${rawToken.slice(0, 6)}••••••${rawToken.slice(-4)}`
            : '••••••'
          : '',
        hasBotToken: Boolean(rawToken),
      };
    }
    return {
      ...merged,
      botToken: rawToken,
      hasBotToken: Boolean(rawToken),
    };
  }

  public static getBackupConfig(): BackupConfig {
    const settings = Database.getSystemSettings();
    return {
      ...DEFAULT_BACKUP_CONFIG,
      ...(settings.backupConfig || {}),
    };
  }
}
