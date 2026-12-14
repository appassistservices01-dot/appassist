import { Router, Response } from 'express';
import { AuthenticatedRequest, requireAuth } from '../middleware/authMiddleware.js';
import { Database } from '../db/database.js';
import { ExportService } from '../services/ExportService.js';
import { FeatureService } from '../services/FeatureService.js';
import { PaymentLink } from '../types.js';

export const reportRouter = Router();

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function getCollectedAmount(link: PaymentLink): number {
  if (typeof link.paidAmount === 'number' && link.paidAmount > 0) {
    return round2(link.paidAmount);
  }
  if (link.status === 'SUCCESS') {
    return round2(link.amount);
  }
  return 0;
}

// GET /api/reports/summary
reportRouter.get('/summary', requireAuth('read_only'), (req: AuthenticatedRequest, res: Response): void => {
  const links = Database.getPaymentLinks();
  const brands = Database.getBrands();
  const gateways = Database.getGatewayAccounts();
  const admins = Database.getAdmins();
  const customers = Database.getCustomers();
  const execConfig = FeatureService.getExecutiveConfig();
  const featureFlags = FeatureService.getFeatureFlags();

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayStart = today.getTime();
  const yesterdayStart = todayStart - 86400000;
  const yesterdayEnd = todayStart - 1;

  const teamMemberBreakdown = admins.map((member) => {
    const memberLinks = links.filter((l) => l.createdByAdminId === member.id);
    const paidLinks = memberLinks.filter((l) => l.status === 'SUCCESS' || (l.paidAmount || 0) > 0);
    const fullPaidCount = memberLinks.filter((l) => l.status === 'SUCCESS').length;
    const totalCollected = memberLinks.reduce((sum, l) => sum + getCollectedAmount(l), 0);
    const conversionRate = memberLinks.length > 0 ? Math.round((fullPaidCount / memberLinks.length) * 100) : 0;

    const todayMemberLinks = memberLinks.filter((l) => new Date(l.createdAt).getTime() >= todayStart);
    const todayCollected = todayMemberLinks.reduce((sum, l) => sum + getCollectedAmount(l), 0);

    const yesterdayMemberLinks = memberLinks.filter((l) => {
      const t = new Date(l.createdAt).getTime();
      return t >= yesterdayStart && t <= yesterdayEnd;
    });
    const yesterdayCollected = yesterdayMemberLinks.reduce((sum, l) => sum + getCollectedAmount(l), 0);

    const recentLinks = memberLinks.slice(0, 5).map((l) => {
      const cust = customers.find((c) => c.id === l.customerId);
      return {
        id: l.id,
        token: l.token,
        amountFormatted: l.amountFormatted,
        paidAmount: getCollectedAmount(l),
        status: l.status,
        linkType: l.linkType || 'standard',
        customerName: cust?.fullName || 'Customer',
        createdAt: l.createdAt,
      };
    });

    return {
      id: member.id,
      name: member.name || member.username,
      username: member.username,
      role: member.role,
      totalLinks: memberLinks.length,
      paidLinks: paidLinks.length,
      totalCollected: round2(totalCollected),
      conversionRate,
      todayLinks: todayMemberLinks.length,
      todayCollected: round2(todayCollected),
      yesterdayLinks: yesterdayMemberLinks.length,
      yesterdayCollected: round2(yesterdayCollected),
      recentLinks,
      lastLoginAt: member.lastLoginAt,
    };
  });

  // Customer behavior & collection analytics
  const paidLinksAll = links.filter((l) => l.status === 'SUCCESS' || (l.paidAmount || 0) > 0);
  const fullPaidAll = links.filter((l) => l.status === 'SUCCESS');
  const totalPaidAmount = links.reduce((sum, l) => sum + getCollectedAmount(l), 0);
  const avgTicketSize = paidLinksAll.length > 0 ? round2(totalPaidAmount / paidLinksAll.length) : 0;

  const repeatBorrowers = customers.filter((c) => links.filter((l) => l.customerId === c.id).length > 1).length;

  const statusDistribution = {
    SUCCESS: fullPaidAll.length,
    PARTIALLY_PAID: links.filter((l) => l.status === 'PARTIALLY_PAID').length,
    PENDING: links.filter((l) => l.status === 'PENDING' || l.status === 'CREATED' || l.status === 'REVIEW_REQUIRED').length,
    EXPIRED: links.filter((l) => l.status === 'EXPIRED').length,
    FAILED: links.filter((l) => l.status === 'FAILED').length,
  };

  const customerBehavior = {
    totalCustomers: customers.length,
    repeatBorrowers,
    avgTicketSize,
    totalCollected: round2(totalPaidAmount),
    overallConversionRate: links.length > 0 ? Math.round((fullPaidAll.length / links.length) * 100) : 0,
    statusDistribution,
  };

  // Partial & Settlement Metrics
  const partialLinks = links.filter((l) => l.allowPartialPayment || l.status === 'PARTIALLY_PAID' || (l.installments?.length || 0) > 1);
  const activePartialLinks = links.filter((l) => l.status === 'PARTIALLY_PAID');
  const partialMetrics = {
    enabledLinks: partialLinks.length,
    activePartiallyPaidCount: activePartialLinks.length,
    partialCollected: round2(activePartialLinks.reduce((s, l) => s + getCollectedAmount(l), 0)),
    partialRemaining: round2(
      activePartialLinks.reduce((s, l) => s + Math.max(0, round2(l.amount - getCollectedAmount(l))), 0)
    ),
  };

  const settlementLinks = links.filter((l) => l.linkType === 'settlement');
  const settlementClosed = settlementLinks.filter((l) => l.status === 'SUCCESS');
  const settlementMetrics = {
    totalSettlementLinks: settlementLinks.length,
    closedSettlementCount: settlementClosed.length,
    originalLoanTotal: round2(
      settlementLinks.reduce((s, l) => s + (l.settlementMeta?.originalLoanAmount || l.amount), 0)
    ),
    settlementPayableTotal: round2(settlementLinks.reduce((s, l) => s + l.amount, 0)),
    settlementCollectedTotal: round2(settlementLinks.reduce((s, l) => s + getCollectedAmount(l), 0)),
    totalWaiverGranted: round2(
      settlementClosed.reduce((s, l) => s + (l.settlementMeta?.waiverAmount || 0), 0)
    ),
  };

  // Executive / Recovery Agent Commission & Target Pressure Leaderboard
  const execMap = new Map<
    string,
    {
      executiveName: string;
      totalCases: number;
      fullPaidCases: number;
      partialCases: number;
      settlementCases: number;
      settlementClosedCases: number;
      totalCollected: number;
      todayCollected: number;
      weeklyLinksCount: number;
      pendingReceivable: number;
      waiverGranted: number;
    }
  >();

  const weekStartMs = Date.now() - 7 * 86400000;

  for (const l of links) {
    const creator = admins.find((a) => a.id === l.createdByAdminId);
    const cust = customers.find((c) => c.id === l.customerId);
    const execName = (l.executiveName || cust?.executiveName || creator?.name || creator?.username || 'Unassigned').trim();
    if (!execMap.has(execName)) {
      execMap.set(execName, {
        executiveName: execName,
        totalCases: 0,
        fullPaidCases: 0,
        partialCases: 0,
        settlementCases: 0,
        settlementClosedCases: 0,
        totalCollected: 0,
        todayCollected: 0,
        weeklyLinksCount: 0,
        pendingReceivable: 0,
        waiverGranted: 0,
      });
    }
    const bucket = execMap.get(execName)!;
    const collected = getCollectedAmount(l);
    const rem = Math.max(0, round2(l.amount - collected));

    bucket.totalCases++;
    if (new Date(l.createdAt).getTime() >= weekStartMs) bucket.weeklyLinksCount++;
    if (l.status === 'SUCCESS') bucket.fullPaidCases++;
    if (l.status === 'PARTIALLY_PAID') bucket.partialCases++;
    if (l.linkType === 'settlement') {
      bucket.settlementCases++;
      if (l.status === 'SUCCESS') {
        bucket.settlementClosedCases++;
        bucket.waiverGranted = round2(bucket.waiverGranted + (l.settlementMeta?.waiverAmount || 0));
      }
    }
    bucket.totalCollected = round2(bucket.totalCollected + collected);

    // Today collected via installments or paidAt
    if (Array.isArray(l.installments) && l.installments.length > 0) {
      for (const inst of l.installments) {
        if (inst.status === 'SUCCESS' && new Date(inst.paidAt).getTime() >= todayStart) {
          bucket.todayCollected = round2(bucket.todayCollected + inst.amount);
        }
      }
    } else if (l.status === 'SUCCESS' && l.paidAt && new Date(l.paidAt).getTime() >= todayStart) {
      bucket.todayCollected = round2(bucket.todayCollected + l.amount);
    }

    if (l.status !== 'EXPIRED' && l.status !== 'CANCELLED') {
      bucket.pendingReceivable = round2(bucket.pendingReceivable + rem);
    }
  }

  const nowDate = new Date();
  const daysInMonth = new Date(nowDate.getFullYear(), nowDate.getMonth() + 1, 0).getDate();
  const remainingDays = Math.max(1, daysInMonth - nowDate.getDate() + 1);
  const pressureThresh = Number(execConfig.pressureAlertThresholdPercent ?? 50);

  const executiveLeaderboard = Array.from(execMap.values())
    .map((row) => {
      const override = execConfig.executiveOverrides[row.executiveName] || {};
      const commissionPercent =
        override.commissionPercent !== undefined
          ? Number(override.commissionPercent)
          : execConfig.defaultCommissionPercent;
      const monthlyTarget =
        override.monthlyTarget !== undefined
          ? Number(override.monthlyTarget)
          : execConfig.defaultMonthlyTarget;
      const dailyTarget =
        override.dailyTarget !== undefined
          ? Number(override.dailyTarget)
          : execConfig.defaultDailyTarget;
      const weeklyLinksTarget =
        override.weeklyLinksTarget !== undefined
          ? Number(override.weeklyLinksTarget)
          : execConfig.defaultWeeklyLinksTarget;

      const commissionEarned = round2((row.totalCollected * commissionPercent) / 100);
      const conversionRate = row.totalCases > 0 ? Math.round((row.fullPaidCases / row.totalCases) * 100) : 0;
      const targetAchievementPercent =
        monthlyTarget > 0 ? Math.min(999, Math.round((row.totalCollected / monthlyTarget) * 100)) : 0;
      const deficitGap = round2(Math.max(0, monthlyTarget - row.totalCollected));
      const requiredDailyRunRate = round2(deficitGap / remainingDays);

      const pressureStatus: 'ON_TRACK' | 'AT_RISK' | 'BEHIND_TARGET' =
        targetAchievementPercent >= 80
          ? 'ON_TRACK'
          : targetAchievementPercent >= pressureThresh
            ? 'AT_RISK'
            : 'BEHIND_TARGET';

      return {
        ...row,
        commissionPercent,
        commissionEarned,
        monthlyTarget,
        dailyTarget,
        weeklyLinksTarget,
        targetAchievementPercent,
        deficitGap,
        requiredDailyRunRate,
        pressureStatus,
        conversionRate,
      };
    })
    .sort((a, b) => b.totalCollected - a.totalCollected || b.fullPaidCases - a.fullPaidCases);

  // Brand-wise aggregation
  const brandBreakdown = brands.map((b) => {
    const brandLinks = links.filter((l) => l.brandId === b.id);
    const paidLinks = brandLinks.filter((l) => l.status === 'SUCCESS');
    const totalAmount = brandLinks.reduce((sum, l) => sum + getCollectedAmount(l), 0);

    return {
      brandId: b.id,
      brandName: b.name,
      totalLinks: brandLinks.length,
      paidCount: paidLinks.length,
      totalCollected: round2(totalAmount),
    };
  });

  // Gateway-wise aggregation
  const gatewayBreakdown = gateways.map((g) => {
    const gwLinks = links.filter((l) => l.gatewayAccountId === g.id);
    const paidLinks = gwLinks.filter((l) => l.status === 'SUCCESS');
    const totalAmount = gwLinks.reduce((sum, l) => sum + getCollectedAmount(l), 0);

    return {
      gatewayId: g.id,
      gatewayName: g.name,
      adapter: g.adapter,
      totalLinks: gwLinks.length,
      paidCount: paidLinks.length,
      totalCollected: round2(totalAmount),
    };
  });

  // Daily collection breakdown (last 7 days, using installments + paidAt)
  const now = Date.now();
  const dailyBreakdown: Array<{ date: string; collected: number; count: number }> = [];

  for (let i = 6; i >= 0; i--) {
    const d = new Date(now - i * 86400000);
    const dStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const dEnd = dStart + 86400000;
    const dateLabel = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    let daySum = 0;
    let dayCount = 0;

    for (const l of links) {
      if (Array.isArray(l.installments) && l.installments.length > 0) {
        for (const inst of l.installments) {
          if (inst.status !== 'SUCCESS') continue;
          const pt = new Date(inst.paidAt).getTime();
          if (pt >= dStart && pt < dEnd) {
            daySum += inst.amount;
            dayCount++;
          }
        }
      } else if (l.status === 'SUCCESS' && l.paidAt) {
        const pt = new Date(l.paidAt).getTime();
        if (pt >= dStart && pt < dEnd) {
          daySum += l.amount;
          dayCount++;
        }
      }
    }

    dailyBreakdown.push({
      date: dateLabel,
      collected: round2(daySum),
      count: dayCount,
    });
  }

  res.json({
    success: true,
    data: {
      teamMemberBreakdown,
      customerBehavior,
      brandBreakdown,
      gatewayBreakdown,
      dailyBreakdown,
      partialMetrics,
      settlementMetrics,
      executiveLeaderboard: featureFlags.executiveLeaderboardEnabled ? executiveLeaderboard : [],
      executiveConfig: execConfig,
      featureFlags,
    },
  });
});

// GET /api/reports/export/csv
reportRouter.get('/export/csv', requireAuth('read_only'), (req: AuthenticatedRequest, res: Response): void => {
  const { type = 'payments' } = req.query;
  const links = Database.getPaymentLinks();
  const customers = Database.getCustomers();
  const brands = Database.getBrands();

  if (type === 'payments') {
    const rows = links.map((l) => {
      const cust = customers.find((c) => c.id === l.customerId);
      const brand = brands.find((b) => b.id === l.brandId);
      const paid = getCollectedAmount(l);
      const rem = Math.max(0, round2(l.amount - paid));
      return {
        token: l.token,
        orderNo: l.merchantOrderNo,
        linkType: l.linkType === 'settlement' ? 'OTS Settlement' : 'Standard',
        customer: cust?.fullName || '',
        brand: brand?.name || '',
        amount: l.amountFormatted,
        paidAmount: paid.toFixed(2),
        remainingAmount: rem.toFixed(2),
        currency: l.currency,
        status: l.status,
        utr: l.gatewayOrderNo || l.manualSubmission?.utrNumber || '',
        createdAt: l.createdAt,
        paidAt: l.paidAt || '',
      };
    });

    const csv = ExportService.toCsv(rows, [
      { key: 'token', label: 'Token' },
      { key: 'orderNo', label: 'Merchant Order No' },
      { key: 'linkType', label: 'Link Type' },
      { key: 'customer', label: 'Customer' },
      { key: 'brand', label: 'Brand' },
      { key: 'amount', label: 'Payable Amount' },
      { key: 'paidAmount', label: 'Paid Amount' },
      { key: 'remainingAmount', label: 'Remaining Balance' },
      { key: 'currency', label: 'Currency' },
      { key: 'status', label: 'Status' },
      { key: 'utr', label: 'UTR / Ref' },
      { key: 'createdAt', label: 'Created At' },
      { key: 'paidAt', label: 'Paid At' },
    ]);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="payments_report.csv"');
    res.send(csv);
    return;
  }

  if (type === 'settlements') {
    const rows = links.map((l) => {
      const cust = customers.find((c) => c.id === l.customerId);
      const brand = brands.find((b) => b.id === l.brandId);
      const paid = getCollectedAmount(l);
      const rem = Math.max(0, round2(l.amount - paid));
      const origAmt = l.settlementMeta?.originalLoanAmount ?? l.amount;
      const waiver = l.settlementMeta?.waiverAmount ?? 0;
      const utrs = Array.isArray(l.installments) && l.installments.length > 0
        ? l.installments.map((i) => `${i.utrOrRef || i.gatewayOrderNo || 'N/A'} (₹${i.amountFormatted})`).join(' | ')
        : l.gatewayOrderNo || l.manualSubmission?.utrNumber || '';

      return {
        token: l.token,
        orderNo: l.merchantOrderNo,
        loanOrderNo: l.loanOrderNumber || '',
        linkType: l.linkType === 'settlement' ? 'Settlement (OTS)' : 'Standard',
        customer: cust?.fullName || '',
        mobile: cust?.mobile || '',
        brand: brand?.name || '',
        executive: l.executiveName || cust?.executiveName || '',
        originalLoanAmount: origAmt.toFixed(2),
        payableAmount: l.amountFormatted,
        waiverAmount: waiver.toFixed(2),
        paidAmount: paid.toFixed(2),
        remainingBalance: rem.toFixed(2),
        status: l.status,
        installmentsCount: l.installments?.length || (l.status === 'SUCCESS' ? 1 : 0),
        utrHistory: utrs,
        officerName: l.settlementMeta?.officerName || '',
        approvalRef: l.settlementMeta?.approvalRef || '',
        createdAt: l.createdAt,
        paidAt: l.paidAt || '',
      };
    });

    const csv = ExportService.toCsv(rows, [
      { key: 'token', label: 'Token' },
      { key: 'orderNo', label: 'Merchant Order No' },
      { key: 'loanOrderNo', label: 'Loan Order No' },
      { key: 'linkType', label: 'Link Type' },
      { key: 'customer', label: 'Customer Name' },
      { key: 'mobile', label: 'Customer Mobile' },
      { key: 'brand', label: 'Brand' },
      { key: 'executive', label: 'Executive / Agent' },
      { key: 'originalLoanAmount', label: 'Original Loan Amount (INR)' },
      { key: 'payableAmount', label: 'Settlement / Payable Amount (INR)' },
      { key: 'waiverAmount', label: 'Waiver Discount (INR)' },
      { key: 'paidAmount', label: 'Total Paid (INR)' },
      { key: 'remainingBalance', label: 'Remaining Balance (INR)' },
      { key: 'status', label: 'Status' },
      { key: 'installmentsCount', label: 'Installments Count' },
      { key: 'utrHistory', label: 'UTR / Reference Breakdown' },
      { key: 'officerName', label: 'Settlement Officer' },
      { key: 'approvalRef', label: 'OTS Approval Ref' },
      { key: 'createdAt', label: 'Created At' },
      { key: 'paidAt', label: 'Closed / Paid At' },
    ]);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="settlement_utr_ledger.csv"');
    res.send(csv);
    return;
  }

  res.status(400).json({ success: false, error: 'Unsupported report export type.' });
});

// GET /api/reports/team-member/:id/dossier
reportRouter.get('/team-member/:id/dossier', requireAuth('manager'), (req: AuthenticatedRequest, res: Response): void => {
  const memberId = req.params.id;
  const admin = Database.getAdmins().find((a) => a.id === memberId || a.username === memberId);

  if (!admin) {
    res.status(404).json({ success: false, error: 'Team member not found.' });
    return;
  }

  const links = Database.getPaymentLinks().filter((l) => l.createdByAdminId === admin.id);
  const customers = Database.getCustomers();
  const brands = Database.getBrands();
  const auditLogs = Database.getAuditLogs().filter((a) => a.adminId === admin.id || a.adminUsername === admin.username);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayStart = today.getTime();
  const yesterdayStart = todayStart - 86400000;
  const yesterdayEnd = todayStart - 1;

  const mapLink = (l: PaymentLink) => {
    const cust = customers.find((c) => c.id === l.customerId);
    const brand = brands.find((b) => b.id === l.brandId);
    return {
      id: l.id,
      token: l.token,
      merchantOrderNo: l.merchantOrderNo,
      amount: l.amount,
      amountFormatted: l.amountFormatted,
      paidAmount: getCollectedAmount(l),
      status: l.status,
      customerName: cust?.fullName || 'Customer',
      customerMobile: cust?.mobile || '',
      brandName: brand?.name || 'Portal',
      createdAt: l.createdAt,
      paidAt: l.paidAt,
    };
  };

  const todayLinks = links.filter((l) => new Date(l.createdAt).getTime() >= todayStart).map(mapLink);
  const yesterdayLinks = links
    .filter((l) => {
      const t = new Date(l.createdAt).getTime();
      return t >= yesterdayStart && t <= yesterdayEnd;
    })
    .map(mapLink);

  const totalPaid = links.filter((l) => l.status === 'SUCCESS');
  const totalCollected = links.reduce((sum, l) => sum + getCollectedAmount(l), 0);

  res.json({
    success: true,
    dossier: {
      member: {
        id: admin.id,
        name: admin.name || admin.username,
        username: admin.username,
        email: admin.email,
        role: admin.role,
        lastLoginAt: admin.lastLoginAt,
        createdAt: admin.createdAt,
      },
      summary: {
        totalLinksCount: links.length,
        paidLinksCount: totalPaid.length,
        totalCollected: round2(totalCollected),
        conversionRate: links.length > 0 ? Math.round((totalPaid.length / links.length) * 100) : 0,
        todayCount: todayLinks.length,
        yesterdayCount: yesterdayLinks.length,
      },
      todayLinks,
      yesterdayLinks,
      auditLogs: auditLogs.slice(0, 50),
    },
  });
});
