import { Router, Response } from 'express';
import { AuthenticatedRequest, requireAuth } from '../middleware/authMiddleware.js';
import { Database, DEFAULT_MANUAL_GATEWAY_CONFIG } from '../db/database.js';
import { PaymentOrchestrator } from '../services/PaymentOrchestrator.js';
import { MultiUpiPoolItem } from '../types.js';

export const manualGatewayRouter = Router();

function maskSecret(secret: string): string {
  if (!secret || secret.length < 6) return '••••••••';
  return secret.slice(0, 3) + '••••••••' + secret.slice(-3);
}

function enrichPoolItemHealth(item: MultiUpiPoolItem) {
  const nowMs = Date.now();
  const oneHourAgo = nowMs - 3600_000;
  const today = new Date().toISOString().slice(0, 10);
  const isNewDay = item.lastResetDate !== today;
  const dailyUsed = isNewDay ? 0 : Number(item.dailyUsedAmount || 0);
  const dailyTxCount = isNewDay ? 0 : Number(item.dailyTxCount || 0);
  const hourlyTimestamps = (item.recentTxTimestamps || []).filter((ts) => ts >= oneHourAgo);
  const cooldownActive = Boolean(item.cooldownUntil && new Date(item.cooldownUntil).getTime() > nowMs);
  const dailyLimitReached = Boolean(item.dailyLimit && item.dailyLimit > 0 && dailyUsed >= item.dailyLimit);
  const hourlyLimitReached = Boolean(item.hourlyTxLimit && item.hourlyTxLimit > 0 && hourlyTimestamps.length >= item.hourlyTxLimit);

  let healthStatus: 'HEALTHY' | 'COOLING' | 'LIMIT_REACHED' | 'HOURLY_CAPPED' | 'PAUSED' = 'HEALTHY';
  if (!item.isActive) {
    healthStatus = 'PAUSED';
  } else if (dailyLimitReached) {
    healthStatus = 'LIMIT_REACHED';
  } else if (hourlyLimitReached) {
    healthStatus = 'HOURLY_CAPPED';
  } else if (cooldownActive) {
    healthStatus = 'COOLING';
  }

  return {
    ...item,
    dailyUsedAmount: dailyUsed,
    dailyTxCount,
    hourlyTxCount: hourlyTimestamps.length,
    dailyUsagePercent:
      item.dailyLimit && item.dailyLimit > 0
        ? Math.min(100, Math.round((dailyUsed / item.dailyLimit) * 100))
        : 0,
    cooldownRemainingSeconds:
      cooldownActive && item.cooldownUntil
        ? Math.max(0, Math.ceil((new Date(item.cooldownUntil).getTime() - nowMs) / 1000))
        : 0,
    healthStatus,
  };
}

// GET /api/manual-gateway/overview
manualGatewayRouter.get('/overview', requireAuth('read_only'), (_req: AuthenticatedRequest, res: Response): void => {
  const accounts = Database.getGatewayAccounts();
  const manualAccounts = accounts.filter((a) => a.adapter === 'manual');
  const manualIds = new Set(manualAccounts.map((a) => a.id));
  const links = Database.getPaymentLinks();

  const manualLinks = links.filter(
    (l) => manualIds.has(l.gatewayAccountId) || (l.activeFallbackGatewayId && manualIds.has(l.activeFallbackGatewayId))
  );

  const todayIso = new Date().toISOString().slice(0, 10);
  let totalVolume = 0;
  let todayVolume = 0;
  let pendingQueueCount = 0;
  let approvedCount = 0;
  let rejectedCount = 0;
  let autoMatchedCount = 0;

  for (const link of manualLinks) {
    if (link.status === 'REVIEW_REQUIRED') pendingQueueCount++;

    const manualInstallments = (link.installments || []).filter(
      (i) => i.status === 'SUCCESS' && i.method === 'manual_upi'
    );
    for (const inst of manualInstallments) {
      const amt = Number(inst.amount || 0);
      totalVolume += amt;
      if ((inst.paidAt || '').slice(0, 10) === todayIso) {
        todayVolume += amt;
      }
    }

    if (link.manualSubmission) {
      if (link.manualSubmission.status === 'APPROVED') approvedCount++;
      if (link.manualSubmission.status === 'REJECTED') rejectedCount++;
      if (link.manualSubmission.autoMatchedByBankSync) autoMatchedCount++;
    }
    if (Array.isArray(link.manualSubmissionHistory)) {
      for (const h of link.manualSubmissionHistory) {
        if (h.status === 'APPROVED') approvedCount++;
        if (h.status === 'REJECTED') rejectedCount++;
        if (h.autoMatchedByBankSync) autoMatchedCount++;
      }
    }
  }

  let activeUpiCount = 0;
  let totalPoolCount = 0;

  const gateways = manualAccounts.map((acc) => {
    const cfg = {
      ...DEFAULT_MANUAL_GATEWAY_CONFIG,
      ...(acc.extraConfig?.manualConfig || {}),
    };
    const enrichedPool = Array.isArray(cfg.upiPool) ? cfg.upiPool.map(enrichPoolItemHealth) : [];
    totalPoolCount += enrichedPool.length;
    activeUpiCount += enrichedPool.filter((p) => p.healthStatus === 'HEALTHY').length;

    const gwLinks = manualLinks.filter(
      (l) => l.gatewayAccountId === acc.id || l.activeFallbackGatewayId === acc.id
    );
    const gwPending = gwLinks.filter((l) => l.status === 'REVIEW_REQUIRED').length;

    return {
      ...acc,
      mchKeyMasked: maskSecret(acc.mchKey),
      mchKey: undefined,
      manualConfig: {
        ...cfg,
        upiPool: enrichedPool,
      },
      stats: {
        totalLinks: gwLinks.length,
        pendingReviews: gwPending,
        activePoolCount: enrichedPool.filter((p) => p.isActive).length,
        healthyPoolCount: enrichedPool.filter((p) => p.healthStatus === 'HEALTHY').length,
      },
    };
  });

  const reviewedTotal = approvedCount + rejectedCount;
  const approvalRate = reviewedTotal > 0 ? Math.round((approvedCount / reviewedTotal) * 100) : 100;

  res.json({
    success: true,
    kpis: {
      totalVolume: Math.round(totalVolume * 100) / 100,
      todayVolume: Math.round(todayVolume * 100) / 100,
      pendingQueueCount,
      approvedCount,
      rejectedCount,
      approvalRate,
      autoMatchedCount,
      activeUpiCount,
      totalPoolCount,
      gatewayCount: gateways.length,
    },
    gateways,
  });
});

// GET /api/manual-gateway/queue
manualGatewayRouter.get('/queue', requireAuth('read_only'), (req: AuthenticatedRequest, res: Response): void => {
  const statusFilter = String(req.query.status || 'PENDING_REVIEW').toUpperCase();
  const search = String(req.query.search || '').trim().toLowerCase();
  const gatewayId = String(req.query.gatewayId || 'ALL');

  const accounts = Database.getGatewayAccounts();
  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const manualIds = new Set(accounts.filter((a) => a.adapter === 'manual').map((a) => a.id));
  const customers = new Map(Database.getCustomers().map((c) => [c.id, c]));
  const brands = new Map(Database.getBrands().map((b) => [b.id, b]));
  const allLinks = Database.getPaymentLinks();

  // Precompute UTR & screenshot hash occurrence indexes across links for instant risk scoring
  const utrLinkMap = new Map<string, Set<string>>();
  const hashLinkMap = new Map<string, Set<string>>();

  for (const l of allLinks) {
    const tokens = `${l.gatewayOrderNo || ''} ${l.manualSubmission?.utrNumber || ''}`
      .split(/[\s,;]+/)
      .map((t) => t.trim().toUpperCase())
      .filter((t) => t.length >= 4);
    for (const tok of tokens) {
      if (!utrLinkMap.has(tok)) utrLinkMap.set(tok, new Set());
      utrLinkMap.get(tok)!.add(l.id);
    }
    if (l.manualSubmission?.screenshotHash) {
      const h = l.manualSubmission.screenshotHash;
      if (!hashLinkMap.has(h)) hashLinkMap.set(h, new Set());
      hashLinkMap.get(h)!.add(l.id);
    }
  }

  const items = allLinks
    .filter((l) => {
      const isManual =
        manualIds.has(l.gatewayAccountId) ||
        (l.activeFallbackGatewayId ? manualIds.has(l.activeFallbackGatewayId) : false);
      if (!isManual) return false;
      if (gatewayId !== 'ALL' && l.gatewayAccountId !== gatewayId && l.activeFallbackGatewayId !== gatewayId) {
        return false;
      }

      const subStatus = l.manualSubmission?.status;
      if (statusFilter === 'PENDING_REVIEW') {
        return l.status === 'REVIEW_REQUIRED';
      }
      if (statusFilter === 'APPROVED') {
        return subStatus === 'APPROVED' || (l.status === 'SUCCESS' && Boolean(l.manualSubmission));
      }
      if (statusFilter === 'REJECTED') {
        return subStatus === 'REJECTED' || (!l.manualSubmission && (l.manualSubmissionHistory || []).some((h) => h.status === 'REJECTED'));
      }
      // ALL: show links that either are REVIEW_REQUIRED or have a submission or submission history
      return l.status === 'REVIEW_REQUIRED' || Boolean(l.manualSubmission) || Boolean(l.manualSubmissionHistory?.length);
    })
    .filter((l) => {
      if (!search) return true;
      const cust = customers.get(l.customerId);
      const haystack = [
        l.token,
        l.shortCode,
        l.merchantOrderNo,
        l.loanOrderNumber,
        l.manualSubmission?.utrNumber,
        l.assignedUpiId,
        cust?.fullName,
        cust?.mobile,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(search);
    })
    .map((l) => {
      const customer = customers.get(l.customerId);
      const brand = brands.get(l.brandId);
      const gw = accountMap.get(l.activeFallbackGatewayId || l.gatewayAccountId);
      const sub = l.manualSubmission;

      const subUtrs = (sub?.utrNumber || '')
        .split(/[\s,;]+/)
        .map((t) => t.trim().toUpperCase())
        .filter((t) => t.length >= 4);
      const duplicateUtr = subUtrs.some((tok) => (utrLinkMap.get(tok)?.size || 0) > 1);
      const duplicateScreenshot = Boolean(
        sub?.screenshotHash && (hashLinkMap.get(sub.screenshotHash)?.size || 0) > 1
      );
      const attemptsCount = (l.manualSubmissionHistory?.length || 0) + (sub ? 1 : 0);
      const expectedTotal = Number(l.exactPayableAmount || l.activePayAmount || l.remainingAmount || l.amount);
      const submittedPaid = Number(sub?.amountPaid || 0);
      const amountMismatch = Boolean(submittedPaid > 0 && Math.abs(submittedPaid - expectedTotal) > 1);

      return {
        linkId: l.id,
        token: l.token,
        shortCode: l.shortCode,
        merchantOrderNo: l.merchantOrderNo,
        loanOrderNumber: l.loanOrderNumber,
        status: l.status,
        amount: l.amount,
        remainingAmount: l.remainingAmount ?? l.amount,
        exactPayableAmount: l.exactPayableAmount,
        convenienceFeeAmount: l.convenienceFeeAmount,
        uniquePaisaOffset: l.uniquePaisaOffset,
        assignedUpiId: l.assignedUpiId,
        assignedUpiLabel: l.assignedUpiLabel,
        gatewayId: gw?.id || l.gatewayAccountId,
        gatewayName: gw?.name || 'Manual Gateway',
        customer: customer
          ? { id: customer.id, fullName: customer.fullName, mobile: customer.mobile, email: customer.email }
          : { id: l.customerId, fullName: 'Customer', mobile: '' },
        brand: brand ? { id: brand.id, name: brand.name, slug: brand.slug } : { id: l.brandId, name: 'Brand', slug: 'pay' },
        manualSubmission: sub,
        historyCount: l.manualSubmissionHistory?.length || 0,
        riskFlags: {
          duplicateUtr,
          duplicateScreenshot,
          highAttempts: attemptsCount >= 3,
          amountMismatch,
        },
        updatedAt: l.updatedAt,
      };
    });

  res.json({
    success: true,
    items,
  });
});

// POST /api/manual-gateway/queue/:linkId/verify
manualGatewayRouter.post('/queue/:linkId/verify', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const { action, note, utrNumber, approvedAmount } = req.body || {};
  if (action !== 'approve' && action !== 'reject') {
    res.status(400).json({ success: false, error: 'Action must be "approve" or "reject".' });
    return;
  }

  const result = PaymentOrchestrator.verifyManualPayment(req.params.linkId, {
    action,
    note,
    utrNumber,
    approvedAmount: approvedAmount !== undefined && approvedAmount !== '' ? Number(approvedAmount) : undefined,
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
  });

  if (!result.success) {
    res.status(400).json({ success: false, error: result.error || 'Verification failed.' });
    return;
  }

  res.json({ success: true, link: result.link });
});

// POST /api/manual-gateway/queue/bulk-verify
manualGatewayRouter.post('/queue/bulk-verify', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const { linkIds, action, note } = req.body || {};
  if (!Array.isArray(linkIds) || linkIds.length === 0) {
    res.status(400).json({ success: false, error: 'Please select at least one payment proof item.' });
    return;
  }
  if (action !== 'approve' && action !== 'reject') {
    res.status(400).json({ success: false, error: 'Action must be "approve" or "reject".' });
    return;
  }

  let succeeded = 0;
  const errors: Array<{ linkId: string; error: string }> = [];

  for (const id of linkIds.slice(0, 100)) {
    const r = PaymentOrchestrator.verifyManualPayment(String(id), {
      action,
      note,
      adminId: req.adminUser!.id,
      adminUsername: req.adminUser!.username,
    });
    if (r.success) {
      succeeded++;
    } else {
      errors.push({ linkId: String(id), error: r.error || 'Failed' });
    }
  }

  res.json({
    success: true,
    processed: Math.min(linkIds.length, 100),
    succeeded,
    failed: errors.length,
    errors,
  });
});

// POST /api/manual-gateway/:gatewayId/pool/:poolItemId/toggle
manualGatewayRouter.post('/:gatewayId/pool/:poolItemId/toggle', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const accounts = Database.getGatewayAccounts();
  const account = accounts.find((a) => a.id === req.params.gatewayId && a.adapter === 'manual');
  if (!account) {
    res.status(404).json({ success: false, error: 'Manual gateway account not found.' });
    return;
  }

  const cfg = {
    ...DEFAULT_MANUAL_GATEWAY_CONFIG,
    ...(account.extraConfig?.manualConfig || {}),
  };
  const pool = Array.isArray(cfg.upiPool) ? [...cfg.upiPool] : [];
  const item = pool.find((p) => p.id === req.params.poolItemId);
  if (!item) {
    res.status(404).json({ success: false, error: 'UPI pool item not found.' });
    return;
  }

  item.isActive = !item.isActive;
  account.extraConfig = {
    ...(account.extraConfig || {}),
    manualConfig: {
      ...cfg,
      upiPool: pool,
    },
  };
  account.updatedAt = new Date().toISOString();
  Database.saveGatewayAccounts(accounts);

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'MANUAL_UPI_POOL_TOGGLED',
    entityType: 'GATEWAY',
    entityId: account.id,
    details: `${item.isActive ? 'Activated' : 'Paused'} pool UPI "${item.label || item.upiId}" (${item.upiId}) on ${account.name}`,
  });

  res.json({
    success: true,
    poolItem: enrichPoolItemHealth(item),
  });
});

// POST /api/manual-gateway/:gatewayId/pool/reset-usage
manualGatewayRouter.post('/:gatewayId/pool/reset-usage', requireAuth('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const { poolItemId } = req.body || {};
  const accounts = Database.getGatewayAccounts();
  const account = accounts.find((a) => a.id === req.params.gatewayId && a.adapter === 'manual');
  if (!account) {
    res.status(404).json({ success: false, error: 'Manual gateway account not found.' });
    return;
  }

  const cfg = {
    ...DEFAULT_MANUAL_GATEWAY_CONFIG,
    ...(account.extraConfig?.manualConfig || {}),
  };
  const today = new Date().toISOString().slice(0, 10);
  const pool = (cfg.upiPool || []).map((p) => {
    if (poolItemId && p.id !== poolItemId) return p;
    return {
      ...p,
      dailyUsedAmount: 0,
      dailyTxCount: 0,
      recentTxTimestamps: [],
      cooldownUntil: undefined,
      lastResetDate: today,
    };
  });

  account.extraConfig = {
    ...(account.extraConfig || {}),
    manualConfig: {
      ...cfg,
      upiPool: pool,
    },
  };
  account.updatedAt = new Date().toISOString();
  Database.saveGatewayAccounts(accounts);

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'MANUAL_UPI_POOL_USAGE_RESET',
    entityType: 'GATEWAY',
    entityId: account.id,
    details: poolItemId
      ? `Reset daily/hourly/cooldown counters for pool item ${poolItemId} on ${account.name}`
      : `Reset all pool counters on ${account.name}`,
  });

  res.json({
    success: true,
    upiPool: pool.map(enrichPoolItemHealth),
  });
});

// POST /api/manual-gateway/:gatewayId/simulate-route
manualGatewayRouter.post('/:gatewayId/simulate-route', requireAuth('read_only'), (req: AuthenticatedRequest, res: Response): void => {
  const amount = Math.max(1, Number(req.body?.amount || 1000));
  const brandId = req.body?.brandId ? String(req.body.brandId) : undefined;
  const accounts = Database.getGatewayAccounts();
  const account = accounts.find((a) => a.id === req.params.gatewayId && a.adapter === 'manual');
  if (!account) {
    res.status(404).json({ success: false, error: 'Manual gateway account not found.' });
    return;
  }

  const resolved = PaymentOrchestrator.resolveManualUpi(account, amount, false, false, {
    brandId,
    previewOnly: true,
  });
  const pricing = PaymentOrchestrator.computeManualCheckoutPricing(undefined, account, amount);

  res.json({
    success: true,
    resolved,
    pricing,
  });
});
