import { Router, Response } from 'express';
import { AuthenticatedRequest, requireAuth } from '../middleware/authMiddleware.js';
import { Database } from '../db/database.js';
import { DpdService } from '../services/DpdService.js';
import { WhatsAppManager } from '../services/WhatsAppManager.js';
import { FeatureService } from '../services/FeatureService.js';

export const dashboardRouter = Router();

dashboardRouter.get('/stats', requireAuth('read_only'), (req: AuthenticatedRequest, res: Response): void => {
  const isPrivileged = ['super_admin', 'admin', 'manager'].includes(req.adminUser!.role);
  const requestedMemberId = typeof req.query.teamMemberId === 'string' && req.query.teamMemberId !== 'ALL' ? req.query.teamMemberId : undefined;
  const targetMemberId = !isPrivileged ? req.adminUser!.id : requestedMemberId;

  let links = Database.getPaymentLinks();
  let auditLogs = Database.getAuditLogs();

  if (targetMemberId) {
    links = links.filter((l) => l.createdByAdminId === targetMemberId);
    auditLogs = auditLogs.filter((a) => a.adminId === targetMemberId);
  }

  const txs = Database.getTransactions();
  const gateways = Database.getGatewayAccounts();

  const totalLinks = links.length;
  let totalCollected = 0;
  let successfulPayments = 0;
  let pendingPayments = 0;
  let failedPayments = 0;
  let expiredLinks = 0;

  const now = new Date();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayStart = today.getTime();
  const yesterdayStart = todayStart - 86400000;
  const yesterdayEnd = todayStart - 1;

  let paymentsToday = 0;
  let collectedToday = 0;
  let linksCreatedToday = 0;
  let linksCreatedYesterday = 0;

  let pendingReviewCount = 0;
  let dpdOverdueCount = 0;
  let partialPaidCount = 0;

  for (const l of links) {
    const createdTime = new Date(l.createdAt).getTime();
    if (createdTime >= todayStart) {
      linksCreatedToday++;
    } else if (createdTime >= yesterdayStart && createdTime <= yesterdayEnd) {
      linksCreatedYesterday++;
    }

    const collectedOnLink =
      typeof l.paidAmount === 'number' && l.paidAmount > 0 ? l.paidAmount : l.status === 'SUCCESS' ? l.amount : 0;

    if (l.status === 'SUCCESS') {
      successfulPayments++;
      totalCollected += collectedOnLink;
      if (l.paidAt && new Date(l.paidAt).getTime() >= todayStart) {
        paymentsToday++;
        collectedToday += collectedOnLink;
      }
    } else if (l.status === 'PARTIALLY_PAID') {
      partialPaidCount++;
      totalCollected += collectedOnLink;
    } else if (l.status === 'REVIEW_REQUIRED') {
      pendingReviewCount++;
      pendingPayments++;
    } else if (l.status === 'PENDING' || l.status === 'CREATED' || l.status === 'PROCESSING') {
      pendingPayments++;
    } else if (l.status === 'FAILED') {
      failedPayments++;
    } else if (l.status === 'EXPIRED') {
      expiredLinks++;
    }

    if (l.status !== 'SUCCESS') {
      const dpd = DpdService.calculateForLink(l);
      if (dpd.dpdDays > 0) dpdOverdueCount++;
    }
  }

  const finalizedTotal = successfulPayments + failedPayments;
  const successRate = finalizedTotal > 0 ? Math.round((successfulPayments / finalizedTotal) * 100) : 100;

  const waAccounts = Database.getWaAccounts().map((a) => WhatsAppManager.enrichAccount(a));
  const connectedWaCount = waAccounts.filter((a) => a.status === 'CONNECTED').length;
  const readyWaCount = waAccounts.filter((a) => a.canSendNow).length;
  const execConfig = FeatureService.getExecutiveConfig();

  const pendingReviewQueue = links
    .filter((l) => l.status === 'REVIEW_REQUIRED')
    .slice(0, 6)
    .map((l) => ({
      id: l.id,
      token: l.token,
      amountFormatted: l.amountFormatted,
      utrNumber: l.manualSubmission?.utrNumber || '',
      submittedAt: l.manualSubmission?.submittedAt || l.updatedAt,
      customerId: l.customerId,
      brandId: l.brandId,
    }));

  // Gateway health indicators
  const gatewayHealth = gateways.map((gw) => ({
    id: gw.id,
    name: gw.name,
    adapter: gw.adapter,
    isActive: gw.isActive,
    isSandbox: gw.isSandbox,
    lastTestedAt: gw.lastTestedAt,
    lastTestStatus: gw.lastTestStatus || 'UNKNOWN',
  }));

  // Recent transactions with customer & brand details
  const customers = Database.getCustomers();
  const brands = Database.getBrands();

  const relevantLinkIds = new Set(links.map((l) => l.id));
  const filteredTxs = targetMemberId ? txs.filter((t) => relevantLinkIds.has(t.paymentLinkId)) : txs;

  const recentTransactions = filteredTxs.slice(0, 10).map((t) => {
    const parentLink = links.find((l) => l.id === t.paymentLinkId);
    const customer = customers.find((c) => c.id === parentLink?.customerId);
    const brand = brands.find((b) => b.id === parentLink?.brandId);

    return {
      id: t.id,
      merchantOrderNo: t.merchantOrderNo,
      gatewayOrderNo: t.gatewayOrderNo,
      amount: t.amount,
      currency: t.currency,
      status: t.status,
      customerName: customer?.fullName || 'N/A',
      customerMobile: customer?.mobile || 'N/A',
      brandName: brand?.name || 'N/A',
      createdAt: t.createdAt,
    };
  });

  const pendingQueueEnriched = pendingReviewQueue.map((q) => {
    const c = customers.find((x) => x.id === q.customerId);
    const b = brands.find((x) => x.id === q.brandId);
    return {
      ...q,
      customerName: c?.fullName || 'Customer',
      customerMobile: c?.mobile || '',
      brandName: b?.name || 'Portal',
    };
  });

  res.json({
    success: true,
    data: {
      totalLinks,
      totalCollected: Math.round(totalCollected * 100) / 100,
      totalCollectedFormatted: totalCollected.toLocaleString('en-IN', { minimumFractionDigits: 2 }),
      successfulPayments,
      partialPaidCount,
      pendingPayments,
      pendingReviewCount,
      failedPayments,
      expiredLinks,
      dpdOverdueCount,
      paymentsToday,
      collectedToday: Math.round(collectedToday * 100) / 100,
      dailyTarget: execConfig.defaultDailyTarget,
      monthlyTarget: execConfig.defaultMonthlyTarget,
      linksCreatedToday,
      linksCreatedYesterday,
      successRate,
      connectedWaCount,
      readyWaCount,
      totalWaCount: waAccounts.length,
      pendingReviewQueue: pendingQueueEnriched,
      gatewayHealth,
      recentTransactions,
      recentActivity: auditLogs.slice(0, 10),
      isFilteredByMember: Boolean(targetMemberId),
      targetMemberId: targetMemberId || null,
    },
  });
});
