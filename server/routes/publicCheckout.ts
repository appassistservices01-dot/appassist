import { Router, Request, Response } from 'express';
import { Database, DEFAULT_BRAND_PAGE_CONFIG, DEFAULT_MANUAL_GATEWAY_CONFIG, DEFAULT_HOME_PAGE_CONFIG } from '../db/database.js';
import { PaymentOrchestrator } from '../services/PaymentOrchestrator.js';
import { TemplateEngine } from '../services/TemplateEngine.js';
import { FeatureService } from '../services/FeatureService.js';
import { DpdService } from '../services/DpdService.js';

export const publicCheckoutRouter = Router();

function sanitizeSafeRedirectUrl(raw?: string): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return val;
    }
  } catch {
    return '';
  }
  return '';
}

// GET /api/public/home - Public informational homepage configuration
publicCheckoutRouter.get('/home', (_req: Request, res: Response): void => {
  const settings = Database.getSystemSettings();
  const config = {
    ...DEFAULT_HOME_PAGE_CONFIG,
    ...(settings.homePageConfig || {}),
  };
  res.json({
    success: true,
    config,
    featureFlags: FeatureService.getFeatureFlags(),
  });
});

// GET /api/public/checkout/:token
publicCheckoutRouter.get('/checkout/:token', (req: Request, res: Response): void => {
  const { token } = req.params;
  const links = Database.getPaymentLinks();
  const link = PaymentOrchestrator.findLinkByTokenOrShortCode(links, token);

  if (!link) {
    res.status(404).json({ success: false, error: 'Payment link not found.' });
    return;
  }

  const brands = Database.getBrands();
  const brand = brands.find((b) => b.id === link.brandId);
  const customers = Database.getCustomers();
  const customer = customers.find((c) => c.id === link.customerId);
  const templates = Database.getTemplates();
  const template = templates.find((t) => t.id === brand?.currentTemplateId) || templates[0];

  const isExpired = new Date(link.expiresAt).getTime() < Date.now();
  const currentStatus = isExpired && link.status !== 'SUCCESS' ? 'EXPIRED' : link.status;

  const repaymentDate = link.repaymentDate || new Date(link.expiresAt).toLocaleDateString('en-GB');
  const loanOrderNo = link.loanOrderNumber || link.merchantOrderNo;
  const pan = link.panNumber || customer?.panNumber;
  const bankAccount = link.bankAccount || customer?.bankAccount;
  const executiveName = link.executiveName || customer?.executiveName;

  // Render template HTML safely
  const renderedHtml = template
    ? TemplateEngine.render(template.htmlContent, {
        payment: {
          amount: link.amountFormatted,
          order_number: link.merchantOrderNo,
          loan_order_number: loanOrderNo,
          repayment_date: repaymentDate,
          loan_principal: link.loanAmount !== undefined ? String(link.loanAmount) : undefined,
          loan_disbursed: link.disbursedAmount !== undefined ? String(link.disbursedAmount) : undefined,
          loan_term: link.loanTerm || undefined,
          loan_interest: link.interestAmount !== undefined ? String(link.interestAmount) : undefined,
          loan_overdue_fee: link.overdueFeeAmount !== undefined ? String(link.overdueFeeAmount) : undefined,
          status: currentStatus === 'PENDING' ? 'Link Pending' : currentStatus,
          created_at: new Date(link.createdAt).toLocaleDateString('en-GB'),
          expires_at: new Date(link.expiresAt).toLocaleDateString('en-GB'),
          reference: link.externalReference || 'N/A',
        },
        customer: {
          name: customer?.fullName || 'Valued Customer',
          mobile: customer?.mobile || '',
          email: customer?.email || '',
          pan,
          bank_account: bankAccount,
          executive_name: executiveName,
          address: customer?.address || '',
          city: customer?.city || '',
          state: customer?.state || '',
          pincode: customer?.pincode || '',
        },
        brand: {
          name: brand?.name || 'Payment Portal',
          logo: brand?.logoUrl || '',
          primary_color: brand?.primaryColor || '#6366f1',
          secondary_color: brand?.secondaryColor || '#818cf8',
          button_color: brand?.buttonColor || brand?.primaryColor || '#6366f1',
          button_text: brand?.buttonText || 'PAY NOW',
          support_email: brand?.supportEmail || '',
          support_phone: brand?.supportPhone || '',
        },
        site: {
          name: brand?.name || 'Payment Portal',
          url: Database.getSystemSettings().siteUrl || '',
        },
      })
    : '';

  // Record visitor analytics
  const userAgent = req.get('user-agent') || '';
  const isMobile = /Mobile|Android|iPhone|iPad/i.test(userAgent);
  const isTablet = /iPad|Tablet/i.test(userAgent);
  const deviceType = isTablet ? 'Tablet' : isMobile ? 'Mobile' : 'Desktop';
  const referrer = req.get('referer') || req.get('referrer') || 'Direct / WhatsApp';
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1').split(',')[0].trim();

  link.viewCount = (link.viewCount || 0) + 1;
  link.lastViewedAt = new Date().toISOString();

  const visitorEvents = Array.isArray(link.visitorEvents) ? [...link.visitorEvents] : [];
  visitorEvents.unshift({
    id: 'evt_' + Math.random().toString(36).slice(2, 8),
    eventType: 'LINK_VIEWED',
    timestamp: new Date().toISOString(),
    ipAddress: ip,
    userAgent: userAgent.slice(0, 150),
    deviceType,
    referrer: referrer.includes('whatsapp') ? 'WhatsApp Link Click' : referrer.slice(0, 100),
  });
  link.visitorEvents = visitorEvents.slice(0, 50); // keep last 50
  Database.savePaymentLinks(links);

  const accounts = Database.getGatewayAccounts();
  const primaryAccount = accounts.find((a) => a.id === link.gatewayAccountId);
  const activeFallback = link.activeFallbackGatewayId
    ? accounts.find((a) => a.id === link.activeFallbackGatewayId && a.isActive)
    : undefined;
  const account = activeFallback || primaryAccount;
  const isManualGateway = account?.adapter === 'manual';
  const flags = FeatureService.getFeatureFlags();

  const dpdInfo = DpdService.calculateForLink(link);
  const baseRemaining =
    link.remainingAmount !== undefined
      ? Math.max(0, Math.round(link.remainingAmount * 100) / 100)
      : Math.max(0, Math.round((link.amount - (link.paidAmount || 0)) * 100) / 100);
  const remainingVal = dpdInfo.applied ? dpdInfo.totalPayableWithFee : baseRemaining;

  let manualConfig = isManualGateway
    ? {
        ...DEFAULT_MANUAL_GATEWAY_CONFIG,
        ...(account?.extraConfig?.manualConfig || {}),
      }
    : undefined;

  if (isManualGateway && account && manualConfig) {
    const lockedPoolItem =
      link.assignedUpiId && manualConfig.lockUpiOnCheckout !== false
        ? (() => {
            const p = manualConfig.upiPool?.find(
              (item) => item.isActive && (item.id === link.assignedPoolItemId || item.upiId.trim() === link.assignedUpiId?.trim())
            );
            const matchesMain = link.assignedUpiId.trim() === manualConfig.upiId?.trim();
            if (!p && !matchesMain && manualConfig.upiPool && manualConfig.upiPool.length > 0) {
              return undefined;
            }
            return {
              upiId: link.assignedUpiId,
              payeeName: p?.payeeName || manualConfig.upiPayeeName,
              customQrImageUrl: p?.customQrImageUrl || manualConfig.customQrImageUrl,
              qrMode: p?.qrMode && p.qrMode !== 'inherit' ? p.qrMode : manualConfig.qrMode,
              poolItemId: link.assignedPoolItemId || p?.id,
              poolLabel: link.assignedUpiLabel || p?.label || p?.payeeName,
              lastPoolRotationAt: account.extraConfig?.lastPoolRotationAt,
              nextPoolRotationAt: undefined,
            };
          })()
        : undefined;

    const resolvedUpi =
      link.status === 'REVIEW_REQUIRED' && link.assignedUpiId
        ? (() => {
            const poolItem = manualConfig.upiPool?.find(
              (p) => p.id === link.assignedPoolItemId || p.upiId.trim() === link.assignedUpiId?.trim()
            );
            return {
              upiId: link.assignedUpiId,
              payeeName: poolItem?.payeeName || manualConfig.upiPayeeName,
              customQrImageUrl: poolItem?.customQrImageUrl || manualConfig.customQrImageUrl,
              qrMode:
                poolItem?.qrMode && poolItem.qrMode !== 'inherit' ? poolItem.qrMode : manualConfig.qrMode,
              poolItemId: link.assignedPoolItemId || poolItem?.id,
              poolLabel: link.assignedUpiLabel || poolItem?.label || poolItem?.payeeName,
              lastPoolRotationAt: account.extraConfig?.lastPoolRotationAt,
              nextPoolRotationAt: undefined,
            };
          })()
        : lockedPoolItem ||
          PaymentOrchestrator.resolveManualUpi(
            account,
            remainingVal || link.amount,
            manualConfig.upiRotationStrategy === 'time_random',
            false,
            { brandId: link.brandId }
          );

    const pricing = PaymentOrchestrator.computeManualCheckoutPricing(
      link,
      account,
      remainingVal || link.amount
    );

    let needsSave = false;
    if (link.status !== 'REVIEW_REQUIRED' && link.status !== 'SUCCESS' && resolvedUpi.upiId) {
      const prevUpi = link.assignedUpiId;
      if (resolvedUpi.upiId !== prevUpi) {
        const strat = manualConfig.upiRotationStrategy;
        PaymentOrchestrator.recordUpiHistory(link, {
          event: !prevUpi
            ? 'checkout_init'
            : strat === 'time_random'
              ? 'time_random_rotate'
              : 'round_robin_rotate',
          previousUpiId: prevUpi,
          newUpiId: resolvedUpi.upiId,
          poolLabel: resolvedUpi.poolLabel,
          poolItemId: resolvedUpi.poolItemId,
          qrMode: resolvedUpi.qrMode,
          amount: remainingVal || link.amount,
          reason: !prevUpi
            ? 'Initial UPI shown on checkout open'
            : `Auto-rotated UPI via ${strat || 'pool'} policy`,
        });
        needsSave = true;
      }
      link.assignedUpiId = resolvedUpi.upiId;
      link.assignedPoolItemId = resolvedUpi.poolItemId;
      link.assignedUpiLabel = resolvedUpi.poolLabel;
    }

    if (
      link.status !== 'SUCCESS' &&
      (link.exactPayableAmount !== pricing.exactPayableAmount ||
        link.convenienceFeeAmount !== pricing.convenienceFeeAmount ||
        link.uniquePaisaOffset !== pricing.uniquePaisaOffset)
    ) {
      link.convenienceFeeAmount = pricing.convenienceFeeAmount;
      link.uniquePaisaOffset = pricing.uniquePaisaOffset;
      link.exactPayableAmount = pricing.exactPayableAmount;
      needsSave = true;
    }

    if (needsSave) {
      Database.savePaymentLinks(links);
    }

    manualConfig = {
      ...manualConfig,
      upiId: resolvedUpi.upiId || manualConfig.upiId,
      upiPayeeName: resolvedUpi.payeeName || manualConfig.upiPayeeName,
      customQrImageUrl: resolvedUpi.customQrImageUrl || manualConfig.customQrImageUrl,
      qrMode: resolvedUpi.qrMode || manualConfig.qrMode,
      redirectOnApproveUrl: sanitizeSafeRedirectUrl(manualConfig.redirectOnApproveUrl),
      assignedPoolItemId: resolvedUpi.poolItemId,
      assignedPoolLabel: resolvedUpi.poolLabel,
      lastPoolRotationAt: resolvedUpi.lastPoolRotationAt,
      nextPoolRotationAt: resolvedUpi.nextPoolRotationAt,
    };
  }

  const safeManualSubmission =
    isManualGateway && link.manualSubmission
      ? {
          id: link.manualSubmission.id,
          utrNumber: link.manualSubmission.utrNumber,
          payerNote: link.manualSubmission.payerNote,
          amountPaid: link.manualSubmission.amountPaid,
          assignedUpiId: link.manualSubmission.assignedUpiId,
          assignedUpiLabel: link.manualSubmission.assignedUpiLabel,
          paymentMethodChoice: link.manualSubmission.paymentMethodChoice,
          screenshotsCount: link.manualSubmission.screenshots?.length || (link.manualSubmission.screenshotDataUrl ? 1 : 0),
          submittedAt: link.manualSubmission.submittedAt,
          status: link.manualSubmission.status,
          reviewedAt: link.manualSubmission.reviewedAt,
          reviewNote: link.manualSubmission.reviewNote,
        }
      : undefined;

  const allowPartialEffective = Boolean(link.allowPartialPayment && flags.partialPaymentsEnabled);
  const safeInstallments = (link.installments || [])
    .filter((i) => i.status === 'SUCCESS')
    .map((i) => ({
      id: i.id,
      amount: i.amount,
      amountFormatted: i.amountFormatted,
      utrOrRef: i.utrOrRef,
      method: i.method,
      status: i.status,
      paidAt: i.paidAt,
      note: i.note,
    }));

  res.json({
    success: true,
    data: {
      featureFlags: flags,
      languageConfig: flags.multiLanguageCheckoutEnabled ? FeatureService.getLanguageConfig() : { defaultLanguage: 'en', allowCustomerSwitch: false, enabledLanguages: ['en'] },
      nocDesignerConfig: FeatureService.getNocDesignerConfig(),
      dpdInfo,
      link: {
        token: link.token,
        shortCode: link.shortCode,
        amount: link.amount,
        amountFormatted: link.amountFormatted,
        currency: link.currency,
        description: link.description,
        externalReference: link.externalReference,
        panNumber: pan,
        bankAccount,
        executiveName,
        loanOrderNumber: link.loanOrderNumber || undefined,
        repaymentDate: link.repaymentDate || undefined,
        loanAmount: link.loanAmount,
        disbursedAmount: link.disbursedAmount,
        loanTerm: link.loanTerm || undefined,
        interestAmount: link.interestAmount,
        overdueFeeAmount: link.overdueFeeAmount,
        dueDate: link.dueDate || undefined,
        merchantOrderNo: link.merchantOrderNo,
        linkType: flags.settlementModeEnabled ? link.linkType || 'standard' : 'standard',
        settlementMeta: flags.settlementModeEnabled ? link.settlementMeta : undefined,
        allowPartialPayment: allowPartialEffective,
        minPartialAmount: allowPartialEffective ? link.minPartialAmount : undefined,
        paidAmount: link.paidAmount || 0,
        remainingAmount: remainingVal,
        activePayAmount: link.activePayAmount,
        exactPayableAmount: link.exactPayableAmount,
        convenienceFeeAmount: link.convenienceFeeAmount,
        uniquePaisaOffset: link.uniquePaisaOffset,
        installments: safeInstallments,
        status: currentStatus,
        isEnabled: link.isEnabled,
        expiresAt: link.expiresAt,
        paidAt: link.paidAt,
        gatewayPayUrl: link.gatewayPayUrl,
        gatewayOrderNo: link.gatewayOrderNo,
        currentGatewayMchOrderNo: link.currentGatewayMchOrderNo,
        gatewayAdapter: account?.adapter || 'eaglepay',
        primaryGatewayAdapter: primaryAccount?.adapter || 'eaglepay',
        fallbackActive: Boolean(activeFallback && primaryAccount && activeFallback.id !== primaryAccount.id),
        fallbackGatewayName: activeFallback?.name,
        orderAttempts: link.orderAttempts || [],
        manualSubmission: safeManualSubmission,
      },
      customer: {
        name: customer?.fullName || 'Valued Customer',
        email: customer?.email,
        mobile: customer?.mobile,
        panNumber: pan,
        bankAccount,
        executiveName,
      },
      brand: {
        name: brand?.name || 'Payment Portal',
        slug: brand?.slug || 'pay',
        logoUrl: brand?.logoUrl,
        primaryColor: brand?.primaryColor || '#6366f1',
        secondaryColor: brand?.secondaryColor || '#818cf8',
        backgroundColor: brand?.backgroundColor || '#f3f4f6',
        buttonColor: brand?.buttonColor || '#6366f1',
        buttonText: brand?.buttonText || 'PAY NOW',
        successTitle: brand?.successTitle || 'Payment Successful',
        successMessage: brand?.successMessage || 'Your payment has been received and verified successfully.',
        pendingTitle: brand?.pendingTitle || 'Payment Processing',
        pendingMessage: brand?.pendingMessage || 'Your payment is currently being processed by the banking system.',
        failedTitle: brand?.failedTitle || 'Payment Unsuccessful',
        failedMessage: brand?.failedMessage || 'Transaction could not be completed. Please try again.',
        supportEmail: brand?.supportEmail,
        supportPhone: brand?.supportPhone,
        pageConfig: {
          ...DEFAULT_BRAND_PAGE_CONFIG,
          ...(brand?.pageConfig || {}),
        },
      },
      manualConfig,
      renderedHtml,
    },
  });
});

// POST /api/public/checkout/:token/pay
publicCheckoutRouter.post('/checkout/:token/pay', async (req: Request, res: Response): Promise<void> => {
  const { token } = req.params;
  const host = req.get('host') || 'localhost:3000';
  const protocol = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
  const originUrl = `${protocol}://${host}`;
  const rawPayAmount = req.body?.payAmount;
  const parsedPayAmount = rawPayAmount !== undefined && rawPayAmount !== null && rawPayAmount !== ''
    ? Number(rawPayAmount)
    : undefined;

  const result = await PaymentOrchestrator.initiateCheckout(token, originUrl, {
    payAmount: parsedPayAmount,
  });

  if (!result.success) {
    res.status(400).json({ success: false, status: result.status, error: result.error });
    return;
  }

  const updatedLink = PaymentOrchestrator.findLinkByTokenOrShortCode(Database.getPaymentLinks(), token);

  res.json({
    success: true,
    mode: result.mode || 'redirect',
    payUrl: result.payUrl,
    seamlessData: result.seamlessData,
    fallbackUsed: result.fallbackUsed,
    fallbackGatewayName: result.fallbackGatewayName,
    isSimulated: result.isSimulated,
    status: result.status,
    targetAmount: result.targetAmount,
    gatewayOrderNo: updatedLink?.gatewayOrderNo,
    mchOrderNo: updatedLink?.currentGatewayMchOrderNo || updatedLink?.merchantOrderNo,
    orderAttempts: updatedLink?.orderAttempts || [],
  });
});

// POST /api/public/checkout/:token/manual-submit
publicCheckoutRouter.post('/checkout/:token/manual-submit', (req: Request, res: Response): void => {
  const { token } = req.params;
  const { utrNumber, screenshotDataUrl, screenshots, paymentMethodChoice, payerNote, paidAmount, paidToUpiId, paidToPoolItemId } = req.body || {};
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1').split(',')[0].trim();

  const result = PaymentOrchestrator.submitManualProof(token, {
    utrNumber,
    screenshotDataUrl,
    screenshots,
    paymentMethodChoice,
    payerNote,
    paidAmount: paidAmount !== undefined && paidAmount !== null && paidAmount !== '' ? Number(paidAmount) : undefined,
    paidToUpiId,
    paidToPoolItemId,
    submittedIp: ip,
  });

  if (!result.success || !result.link) {
    res.status(400).json({ success: false, error: result.error || 'Failed to submit payment proof.' });
    return;
  }

  res.json({
    success: true,
    status: result.link.status,
    manualSubmission: result.link.manualSubmission
      ? {
          id: result.link.manualSubmission.id,
          utrNumber: result.link.manualSubmission.utrNumber,
          payerNote: result.link.manualSubmission.payerNote,
          amountPaid: result.link.manualSubmission.amountPaid,
          paymentMethodChoice: result.link.manualSubmission.paymentMethodChoice,
          screenshotsCount:
            result.link.manualSubmission.screenshots?.length ||
            (result.link.manualSubmission.screenshotDataUrl ? 1 : 0),
          submittedAt: result.link.manualSubmission.submittedAt,
          status: result.link.manualSubmission.status,
        }
      : undefined,
  });
});

// POST /api/public/checkout/:token/check-status
publicCheckoutRouter.post('/checkout/:token/check-status', async (req: Request, res: Response): Promise<void> => {
  const { token } = req.params;
  const link = PaymentOrchestrator.findLinkByTokenOrShortCode(Database.getPaymentLinks(), token);

  if (!link) {
    res.status(404).json({ success: false, error: 'Payment link not found.' });
    return;
  }

  const result = await PaymentOrchestrator.queryAndUpdateStatus(link.id, 'Customer Status Poll');
  res.json(result);
});

// POST /api/public/checkout/:token/telemetry (Silent zero-UI checkout telemetry)
publicCheckoutRouter.post('/checkout/:token/telemetry', (req: Request, res: Response): void => {
  try {
    const flags = FeatureService.getFeatureFlags();
    if (!flags.silentTelemetryEnabled) {
      res.json({ success: true });
      return;
    }

    const { token } = req.params;
    const links = Database.getPaymentLinks();
    const link = PaymentOrchestrator.findLinkByTokenOrShortCode(links, token);
    if (!link) {
      res.json({ success: true });
      return;
    }

    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1').split(',')[0].trim();
    const ua = req.get('user-agent') || '';
    const body = req.body || {};

    const evtType = String(body.eventType || 'DEVICE_FINGERPRINT').slice(0, 40);
    const visitorEvents = Array.isArray(link.visitorEvents) ? [...link.visitorEvents] : [];
    visitorEvents.unshift({
      id: 'tel_' + Math.random().toString(36).slice(2, 9),
      eventType: evtType,
      timestamp: new Date().toISOString(),
      ipAddress: ip,
      userAgent: ua.slice(0, 180),
      deviceType: String(body.deviceType || (/Mobile|Android|iPhone/i.test(ua) ? 'Mobile' : 'Desktop')).slice(0, 30),
      screenRes: body.screenRes ? String(body.screenRes).slice(0, 40) : undefined,
      colorDepth: typeof body.colorDepth === 'number' ? body.colorDepth : undefined,
      timezone: body.timezone ? String(body.timezone).slice(0, 60) : undefined,
      platform: body.platform ? String(body.platform).slice(0, 50) : undefined,
      language: body.language ? String(body.language).slice(0, 40) : undefined,
      cpuCores: typeof body.cpuCores === 'number' ? body.cpuCores : undefined,
      deviceMemoryGb: typeof body.deviceMemoryGb === 'number' ? body.deviceMemoryGb : undefined,
      connectionType: body.connectionType ? String(body.connectionType).slice(0, 30) : undefined,
      rttMs: typeof body.rttMs === 'number' ? body.rttMs : undefined,
      touchSupport: typeof body.touchSupport === 'boolean' ? body.touchSupport : undefined,
      webglFingerprint: body.webglFingerprint ? String(body.webglFingerprint).slice(0, 80) : undefined,
      dwellSeconds: typeof body.dwellSeconds === 'number' ? Math.round(body.dwellSeconds) : undefined,
      detail: body.detail ? String(body.detail).slice(0, 120) : undefined,
      referrer: body.referrer ? String(body.referrer).slice(0, 120) : undefined,
    });

    link.visitorEvents = visitorEvents.slice(0, 80);
    if (evtType === 'UPI_COPY' || evtType === 'UPI_APP_TAP' || evtType === 'PAY_CLICK') {
      link.clickCount = (link.clickCount || 0) + 1;
      link.lastClickedAt = new Date().toISOString();
    }
    Database.savePaymentLinks(links);
  } catch {}
  res.json({ success: true });
});
