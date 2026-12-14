import crypto from 'node:crypto';
import { Router, Response } from 'express';
import { AuthenticatedRequest, requireAuth } from '../middleware/authMiddleware.js';
import { Database, DEFAULT_HOME_PAGE_CONFIG } from '../db/database.js';
import { PaymentOrchestrator } from '../services/PaymentOrchestrator.js';
import { ExportService } from '../services/ExportService.js';
import {
  Brand,
  BrandTemplate,
  Customer,
  GatewayAccount,
  NoticeTemplate,
  PaymentLink,
  PaymentStatus,
  PaymentStatusHistory,
  TemplateVersion,
} from '../types.js';

import { FeatureService } from '../services/FeatureService.js';
import { DpdService } from '../services/DpdService.js';
import { RiskService } from '../services/RiskService.js';

export const paymentLinkRouter = Router();

function computeLinkUrls(link: PaymentLink, brand?: Brand) {
  const slug = brand?.slug || 'pay';
  const publicUrl = `/${slug}/pay/${link.token}`;
  const shortUrl = link.shortCode ? `/s/${link.shortCode}` : `/s/${link.token}`;
  const domains = FeatureService.getCustomDomains().filter((d) => d.isActive);
  const matchedDomain =
    (brand?.customDomain && brand.customDomain.trim()) ||
    domains.find((d) => d.brandId === brand?.id)?.domain ||
    domains.find((d) => d.isPrimary)?.domain ||
    domains[0]?.domain;
  const customDomainUrl = matchedDomain
    ? `https://${matchedDomain.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}${publicUrl}`
    : undefined;
  return { publicUrl, shortUrl, customDomainUrl };
}

const UNPAID_STATUSES: PaymentStatus[] = ['CREATED', 'PENDING', 'PROCESSING', 'PARTIALLY_PAID', 'FAILED', 'REVIEW_REQUIRED'];

function getFilteredPaymentLinks(req: AuthenticatedRequest): PaymentLink[] {
  const { status, brandId, customerId, search, createdByAdminId, datePreset, startDate, endDate, ids, linkType } = req.query;
  const isPrivileged = ['super_admin', 'admin', 'manager'].includes(req.adminUser!.role);
  let links = Database.getPaymentLinks();

  if (linkType && typeof linkType === 'string' && linkType !== 'ALL') {
    if (linkType === 'settlement') {
      links = links.filter((l) => l.linkType === 'settlement');
    } else if (linkType === 'standard') {
      links = links.filter((l) => l.linkType !== 'settlement');
    }
  }

  // 1. Role-based isolation: Team members (e.g. link_creator) ONLY see links created by themselves
  if (!isPrivileged) {
    links = links.filter((l) => l.createdByAdminId === req.adminUser!.id);
  } else if (createdByAdminId && typeof createdByAdminId === 'string' && createdByAdminId !== 'ALL') {
    links = links.filter((l) => l.createdByAdminId === createdByAdminId);
  }

  // Optional explicit ID list filter (e.g., export selected rows)
  if (ids && typeof ids === 'string' && ids.trim()) {
    const idSet = new Set(ids.split(',').map((s) => s.trim()).filter(Boolean));
    if (idSet.size > 0) {
      links = links.filter((l) => idSet.has(l.id));
    }
  }

  // 2. Date presets & custom range filtering
  const now = Date.now();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayStart = today.getTime();
  const yesterdayStart = todayStart - 86400000;
  const yesterdayEnd = todayStart - 1;

  if (datePreset === 'today') {
    links = links.filter((l) => new Date(l.createdAt).getTime() >= todayStart);
  } else if (datePreset === 'yesterday') {
    links = links.filter((l) => {
      const t = new Date(l.createdAt).getTime();
      return t >= yesterdayStart && t <= yesterdayEnd;
    });
  } else if (datePreset === '7days') {
    links = links.filter((l) => new Date(l.createdAt).getTime() >= now - 7 * 86400000);
  } else if (datePreset === '30days') {
    links = links.filter((l) => new Date(l.createdAt).getTime() >= now - 30 * 86400000);
  } else if (startDate && typeof startDate === 'string') {
    const sTime = new Date(startDate).getTime();
    const eTime = endDate && typeof endDate === 'string' ? new Date(endDate).getTime() + 86399999 : now;
    if (!isNaN(sTime)) {
      links = links.filter((l) => {
        const t = new Date(l.createdAt).getTime();
        return t >= sTime && t <= eTime;
      });
    }
  }

  // 3. Status filter (supports 'UNPAID' preset or comma-separated list)
  if (status && typeof status === 'string' && status !== 'ALL') {
    if (status === 'UNPAID') {
      links = links.filter((l) => UNPAID_STATUSES.includes(l.status));
    } else if (status.includes(',')) {
      const allowed = new Set(status.split(',').map((s) => s.trim().toUpperCase()));
      links = links.filter((l) => allowed.has(l.status));
    } else {
      links = links.filter((l) => l.status === status);
    }
  }

  if (brandId && typeof brandId === 'string' && brandId !== 'ALL') {
    links = links.filter((l) => l.brandId === brandId);
  }
  if (customerId && typeof customerId === 'string') {
    links = links.filter((l) => l.customerId === customerId);
  }
  if (search && typeof search === 'string' && search.trim()) {
    const q = search.trim().toLowerCase();
    const customers = Database.getCustomers();
    links = links.filter((l) => {
      const cust = customers.find((c) => c.id === l.customerId);
      return (
        l.token.toLowerCase().includes(q) ||
        l.merchantOrderNo.toLowerCase().includes(q) ||
        (l.loanOrderNumber && l.loanOrderNumber.toLowerCase().includes(q)) ||
        (l.externalReference && l.externalReference.toLowerCase().includes(q)) ||
        (l.manualSubmission?.utrNumber && l.manualSubmission.utrNumber.toLowerCase().includes(q)) ||
        (cust && (cust.fullName.toLowerCase().includes(q) || (cust.mobile && cust.mobile.toLowerCase().includes(q))))
      );
    });
  }

  return links;
}

// GET /api/payment-links
paymentLinkRouter.get('/', requireAuth('read_only'), (req: AuthenticatedRequest, res: Response): void => {
  const links = getFilteredPaymentLinks(req);

  const customers = Database.getCustomers();
  const brands = Database.getBrands();
  const gateways = Database.getGatewayAccounts();
  const admins = Database.getAdmins();

  const enriched = links.map((l) => {
    const customer = customers.find((c) => c.id === l.customerId);
    const brand = brands.find((b) => b.id === l.brandId);
    const gateway = gateways.find((g) => g.id === l.gatewayAccountId);
    const creator = admins.find((a) => a.id === l.createdByAdminId);
    const isExpired = new Date(l.expiresAt).getTime() < Date.now();
    const dpdInfo = DpdService.calculateForLink(l);
    const riskAssessment = RiskService.assessPaymentLink(l, customer, customers, links);
    const urls = computeLinkUrls(l, brand);

    return {
      ...l,
      customerName: customer?.fullName || 'N/A',
      customerMobile: customer?.mobile || 'N/A',
      customerEmail: customer?.email || 'N/A',
      brandName: brand?.name || 'N/A',
      brandSlug: brand?.slug || 'pay',
      brandLogo: brand?.logoUrl,
      gatewayName: gateway?.name || 'N/A',
      gatewayAdapter: gateway?.adapter || 'eaglepay',
      createdByName: creator?.name || creator?.username || 'Administrator',
      createdByUsername: creator?.username || 'admin',
      isExpired,
      dpdInfo,
      riskAssessment,
      ...urls,
    };
  });

  res.json({ success: true, links: enriched });
});

// GET /api/payment-links/export/csv (Filtered CSV Export)
paymentLinkRouter.get('/export/csv', requireAuth('read_only'), (req: AuthenticatedRequest, res: Response): void => {
  const links = getFilteredPaymentLinks(req);
  const customers = Database.getCustomers();
  const brands = Database.getBrands();

  const rows = links.map((l) => {
    const cust = customers.find((c) => c.id === l.customerId);
    const brand = brands.find((b) => b.id === l.brandId);
    const paidVal = l.paidAmount !== undefined && l.paidAmount > 0 ? l.paidAmount : l.status === 'SUCCESS' ? l.amount : 0;
    const remVal = l.remainingAmount !== undefined ? l.remainingAmount : Math.max(0, Math.round((l.amount - paidVal) * 100) / 100);
    const origLoan = l.settlementMeta?.originalLoanAmount ?? l.amount;
    const waiverAmt = l.settlementMeta?.waiverAmount ?? 0;
    const utrs = Array.isArray(l.installments) && l.installments.length > 0
      ? l.installments.map((i) => `${i.utrOrRef || i.gatewayOrderNo || 'N/A'} (₹${i.amountFormatted})`).join(' | ')
      : l.gatewayOrderNo || l.manualSubmission?.utrNumber || '';
    return {
      token: l.token,
      merchantOrderNo: l.merchantOrderNo,
      loanOrderNumber: l.loanOrderNumber || '',
      linkType: l.linkType === 'settlement' ? 'Settlement (OTS)' : 'Standard',
      customer: cust?.fullName || '',
      mobile: cust?.mobile || '',
      email: cust?.email || '',
      brand: brand?.name || '',
      originalLoanAmount: origLoan.toFixed(2),
      amount: l.amountFormatted,
      waiverAmount: waiverAmt.toFixed(2),
      paidAmount: paidVal.toFixed(2),
      remainingAmount: remVal.toFixed(2),
      allowPartial: l.allowPartialPayment ? 'Yes' : 'No',
      installmentsCount: l.installments?.length || (l.status === 'SUCCESS' ? 1 : 0),
      utrs,
      currency: l.currency,
      status: l.status,
      isEnabled: l.isEnabled ? 'Yes' : 'No',
      createdAt: l.createdAt,
      expiresAt: l.expiresAt,
      paidAt: l.paidAt || '',
    };
  });

  const csv = ExportService.toCsv(rows, [
    { key: 'token', label: 'Link Token' },
    { key: 'merchantOrderNo', label: 'Merchant Order No' },
    { key: 'loanOrderNumber', label: 'Loan Order No' },
    { key: 'linkType', label: 'Link Type' },
    { key: 'customer', label: 'Customer Name' },
    { key: 'mobile', label: 'Customer Mobile' },
    { key: 'email', label: 'Customer Email' },
    { key: 'brand', label: 'Brand' },
    { key: 'originalLoanAmount', label: 'Original Loan (INR)' },
    { key: 'amount', label: 'Payable / Settlement (INR)' },
    { key: 'waiverAmount', label: 'OTS Waiver (INR)' },
    { key: 'paidAmount', label: 'Paid Amount (INR)' },
    { key: 'remainingAmount', label: 'Remaining Balance (INR)' },
    { key: 'allowPartial', label: 'Partial/EMI Allowed' },
    { key: 'installmentsCount', label: 'Installments Count' },
    { key: 'utrs', label: 'UTR / References' },
    { key: 'currency', label: 'Currency' },
    { key: 'status', label: 'Status' },
    { key: 'isEnabled', label: 'Enabled' },
    { key: 'createdAt', label: 'Created At' },
    { key: 'expiresAt', label: 'Expires At' },
    { key: 'paidAt', label: 'Paid At' },
  ]);

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="payment_links_export.csv"');
  res.send(csv);
});

// GET /api/payment-links/export/json (Portable Full Multi-Brand JSON Backup v2 for Server Migration)
paymentLinkRouter.get('/export/json', requireAuth('read_only'), (req: AuthenticatedRequest, res: Response): void => {
  const links = getFilteredPaymentLinks(req);
  const customers = Database.getCustomers();
  const allBrands = Database.getBrands();
  const allTemplates = Database.getTemplates();
  const allTemplateVersions = Database.getTemplateVersions();
  const allGateways = Database.getGatewayAccounts();
  const settings = Database.getSystemSettings();
  const isPrivileged = ['super_admin', 'admin', 'manager'].includes(req.adminUser!.role);
  const includeEnv = req.query.includeEnvironment !== 'false';

  const bundleLinks = links.map((l) => {
    const customer = customers.find((c) => c.id === l.customerId);
    const brand = allBrands.find((b) => b.id === l.brandId);
    const gateway = allGateways.find((g) => g.id === l.gatewayAccountId);

    return {
      ...l,
      brandName: brand?.name || '',
      brandSlug: brand?.slug || '',
      gatewayName: gateway?.name || '',
      gatewayAdapter: gateway?.adapter || 'eaglepay',
      customer: customer
        ? {
            id: customer.id,
            fullName: customer.fullName,
            mobile: customer.mobile,
            email: customer.email,
            panNumber: customer.panNumber,
            bankAccount: customer.bankAccount,
            executiveName: customer.executiveName,
            address: customer.address,
            city: customer.city,
            state: customer.state,
            pincode: customer.pincode,
            externalReference: customer.externalReference,
            businessReference: customer.businessReference,
            notes: customer.notes,
          }
        : undefined,
    };
  });

  // Collect all brands & templates needed (all brands for privileged full-env export, or referenced brands)
  const referencedBrandIds = new Set(links.map((l) => l.brandId));
  const exportedBrands = includeEnv
    ? isPrivileged
      ? allBrands
      : allBrands.filter((b) => referencedBrandIds.has(b.id))
    : [];
  const exportedBrandIdSet = new Set(exportedBrands.map((b) => b.id));
  const exportedBrandTemplates = includeEnv
    ? allTemplates.filter((t) => exportedBrandIdSet.has(t.brandId) || exportedBrands.some((b) => b.currentTemplateId === t.id))
    : [];
  const exportedTemplateIdSet = new Set(exportedBrandTemplates.map((t) => t.id));
  const exportedTemplateVersions = includeEnv
    ? allTemplateVersions.filter((v) => exportedTemplateIdSet.has(v.templateId))
    : [];

  // Collect gateway accounts (omit mchKey secret for non-privileged roles)
  const referencedGwIds = new Set(links.map((l) => l.gatewayAccountId));
  const rawGateways = includeEnv
    ? isPrivileged
      ? allGateways
      : allGateways.filter((g) => referencedGwIds.has(g.id))
    : [];
  const exportedGateways = rawGateways.map((g) =>
    isPrivileged
      ? { ...g }
      : {
          ...g,
          mchKey: '',
        }
  );

  const exportedNoticeTemplates = includeEnv && isPrivileged ? Database.getNoticeTemplates() : [];
  const exportedHomeConfig = includeEnv && isPrivileged ? settings.homePageConfig || DEFAULT_HOME_PAGE_CONFIG : undefined;
  const exportedSiteDefaults =
    includeEnv && isPrivileged
      ? {
          siteName: settings.siteName,
          defaultCurrency: settings.defaultCurrency,
          defaultExpiryHours: settings.defaultExpiryHours,
          defaultOgTitle: settings.defaultOgTitle,
          defaultOgDescription: settings.defaultOgDescription,
          defaultOgImageUrl: settings.defaultOgImageUrl,
          featureFlags: FeatureService.getFeatureFlags(),
          alertsConfig: FeatureService.getAlertsConfig(),
          executiveConfig: FeatureService.getExecutiveConfig(),
          autoApproveBankUtrMatch: settings.autoApproveBankUtrMatch ?? true,
        }
      : undefined;

  const payload = {
    exportVersion: 2,
    exportedAt: new Date().toISOString(),
    exportedBy: req.adminUser?.username || 'admin',
    sourceSiteName: settings.siteName || 'AppAssistServices',
    filters: {
      status: req.query.status || 'ALL',
      brandId: req.query.brandId || 'ALL',
      datePreset: req.query.datePreset || 'all',
      search: req.query.search || '',
    },
    totalLinks: bundleLinks.length,
    totalBrands: exportedBrands.length,
    totalGateways: exportedGateways.length,
    brands: exportedBrands,
    brandTemplates: exportedBrandTemplates,
    templateVersions: exportedTemplateVersions,
    gatewayAccounts: exportedGateways,
    noticeTemplates: exportedNoticeTemplates,
    homePageConfig: exportedHomeConfig,
    siteDefaults: exportedSiteDefaults,
    links: bundleLinks,
  };

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'PAYMENT_LINKS_BULK_EXPORTED',
    entityType: 'PAYMENT_LINK',
    details: `Exported ${bundleLinks.length} link(s), ${exportedBrands.length} brand(s), ${exportedGateways.length} gateway(s) to JSON backup v2`,
  });

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="appassist-full-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.send(JSON.stringify(payload, null, 2));
});

// POST /api/payment-links/import (Bulk Import Payment Links + Customers + Full Brands, Templates & Gateways)
paymentLinkRouter.post('/import', requireAuth(['operator', 'link_creator']), (req: AuthenticatedRequest, res: Response): void => {
  const {
    links: incomingLinks,
    brands: incomingBrands,
    brandTemplates: incomingTemplates,
    templateVersions: incomingTemplateVersions,
    gatewayAccounts: incomingGateways,
    noticeTemplates: incomingNoticeTemplates,
    homePageConfig: incomingHomeConfig,
    siteDefaults: incomingSiteDefaults,
    duplicateStrategy = 'skip',
    brandMode = 'auto_restore',
    syncExistingBrands = false,
    targetBrandId,
    gatewayMode = 'auto_restore',
    syncExistingGateways = false,
    targetGatewayAccountId,
    restoreNoticeTemplates = true,
    restoreHomeConfig = false,
    extendExpiryHours = 0,
  } = req.body || {};

  if (!Array.isArray(incomingLinks) || incomingLinks.length === 0) {
    res.status(400).json({ success: false, error: 'Please provide a valid array of payment links to import.' });
    return;
  }

  const isPrivileged = ['super_admin', 'admin', 'manager'].includes(req.adminUser!.role);
  const canManageGateways = isPrivileged || (req.adminUser!.permissions || []).includes('gateways:manage');
  const existingLinks = Database.getPaymentLinks();
  const existingCustomers = Database.getCustomers();
  const brands = Database.getBrands();
  const templates = Database.getTemplates();
  const templateVersions = Database.getTemplateVersions();
  const gateways = Database.getGatewayAccounts();
  const admins = Database.getAdmins();
  const history = Database.getPaymentStatusHistory();

  const nowIso = new Date().toISOString();
  let brandsCreated = 0;
  let brandsUpdated = 0;
  let templatesRestored = 0;
  let gatewaysCreated = 0;
  let gatewaysUpdated = 0;
  let noticeTemplatesRestored = 0;
  let homeConfigRestored = false;

  const brandIdMap = new Map<string, Brand>();
  const brandSlugMap = new Map<string, Brand>();
  const defaultTemplateHtml =
    templates[0]?.htmlContent ||
    '<div style="font-family:sans-serif;padding:24px;"><h2>{{brand.name}}</h2><p>Amount: ₹{{payment.amount}}</p></div>';

  // Step A: Restore / Create Brands & HTML Templates if brandMode === 'auto_restore'
  const ensureTemplateForBrand = (
    brandObj: Brand,
    bundleTpl?: any,
    forceUpdateHtml = false
  ): string => {
    const existingTpl = templates.find((t) => t.id === brandObj.currentTemplateId || t.brandId === brandObj.id);
    if (existingTpl) {
      if (forceUpdateHtml && bundleTpl?.htmlContent) {
        existingTpl.htmlContent = String(bundleTpl.htmlContent);
        if (bundleTpl.name) existingTpl.name = String(bundleTpl.name);
        existingTpl.updatedAt = nowIso;
        templatesRestored++;
      }
      return existingTpl.id;
    }

    const newTplId =
      bundleTpl?.id && !templates.some((t) => t.id === bundleTpl.id)
        ? String(bundleTpl.id)
        : 'tpl_' + crypto.randomBytes(6).toString('hex');
    const verId = 'tver_' + crypto.randomBytes(6).toString('hex');
    const htmlContent = String(bundleTpl?.htmlContent || defaultTemplateHtml);

    const newTpl: BrandTemplate = {
      id: newTplId,
      brandId: brandObj.id,
      name: String(bundleTpl?.name || `${brandObj.name} Checkout Page`),
      htmlContent,
      status: 'published',
      activeVersionId: verId,
      createdAt: bundleTpl?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    templates.push(newTpl);

    const matchingVer = Array.isArray(incomingTemplateVersions)
      ? incomingTemplateVersions.find((v: any) => v.templateId === bundleTpl?.id)
      : undefined;
    const newVer: TemplateVersion = {
      id: verId,
      templateId: newTplId,
      versionNumber: Number(matchingVer?.versionNumber) || 1,
      htmlContent,
      changeNotes: 'Restored via Bulk Multi-Brand Backup',
      createdAt: nowIso,
      createdBy: req.adminUser!.username,
    };
    templateVersions.unshift(newVer);
    templatesRestored++;
    return newTplId;
  };

  if (brandMode === 'auto_restore') {
    const incomingTemplateList = Array.isArray(incomingTemplates) ? incomingTemplates : [];

    // 1. Restore explicit v2 brand definitions (colors, logo, messages, custom HTML page)
    if (Array.isArray(incomingBrands)) {
      for (const rawB of incomingBrands) {
        if (!rawB || !rawB.name) continue;
        const cleanSlug =
          String(rawB.slug || rawB.name)
            .toLowerCase()
            .replace(/[^a-z0-9-_]/g, '-')
            .replace(/-+/g, '-')
            .replace(/^-|-$/g, '') || 'brand-' + crypto.randomBytes(3).toString('hex');

        const bundleTpl = incomingTemplateList.find(
          (t: any) => t.brandId === rawB.id || (rawB.currentTemplateId && t.id === rawB.currentTemplateId)
        );

        let targetBrand = brands.find(
          (b) => b.id === rawB.id || b.slug.toLowerCase() === cleanSlug
        );

        if (!targetBrand) {
          const newBrandId =
            rawB.id && !brands.some((b) => b.id === rawB.id)
              ? String(rawB.id)
              : 'brand_' + crypto.randomBytes(6).toString('hex');

          targetBrand = {
            id: newBrandId,
            name: String(rawB.name).trim(),
            slug: cleanSlug,
            logoUrl: rawB.logoUrl || '',
            primaryColor: rawB.primaryColor || '#0f766e',
            secondaryColor: rawB.secondaryColor || '#14b8a6',
            backgroundColor: rawB.backgroundColor || '#f0fdfa',
            buttonColor: rawB.buttonColor || rawB.primaryColor || '#0f766e',
            buttonText: rawB.buttonText || 'PAY NOW',
            successTitle: rawB.successTitle,
            successMessage: rawB.successMessage,
            pendingTitle: rawB.pendingTitle,
            pendingMessage: rawB.pendingMessage,
            failedTitle: rawB.failedTitle,
            failedMessage: rawB.failedMessage,
            supportEmail: rawB.supportEmail || '',
            supportPhone: rawB.supportPhone || '',
            isActive: rawB.isActive !== undefined ? Boolean(rawB.isActive) : true,
            currentTemplateId: '',
            ogTitle: rawB.ogTitle,
            ogDescription: rawB.ogDescription,
            ogImageUrl: rawB.ogImageUrl,
            pageConfig: rawB.pageConfig && typeof rawB.pageConfig === 'object' ? rawB.pageConfig : undefined,
            createdAt: rawB.createdAt || nowIso,
            updatedAt: nowIso,
          };
          targetBrand.currentTemplateId = ensureTemplateForBrand(targetBrand, bundleTpl, true);
          brands.push(targetBrand);
          brandsCreated++;
        } else if (syncExistingBrands) {
          targetBrand.name = String(rawB.name).trim();
          if (rawB.logoUrl !== undefined) targetBrand.logoUrl = rawB.logoUrl;
          if (rawB.primaryColor) targetBrand.primaryColor = rawB.primaryColor;
          if (rawB.secondaryColor) targetBrand.secondaryColor = rawB.secondaryColor;
          if (rawB.backgroundColor) targetBrand.backgroundColor = rawB.backgroundColor;
          if (rawB.buttonColor) targetBrand.buttonColor = rawB.buttonColor;
          if (rawB.buttonText !== undefined) targetBrand.buttonText = rawB.buttonText;
          if (rawB.successTitle !== undefined) targetBrand.successTitle = rawB.successTitle;
          if (rawB.successMessage !== undefined) targetBrand.successMessage = rawB.successMessage;
          if (rawB.pendingTitle !== undefined) targetBrand.pendingTitle = rawB.pendingTitle;
          if (rawB.pendingMessage !== undefined) targetBrand.pendingMessage = rawB.pendingMessage;
          if (rawB.failedTitle !== undefined) targetBrand.failedTitle = rawB.failedTitle;
          if (rawB.failedMessage !== undefined) targetBrand.failedMessage = rawB.failedMessage;
          if (rawB.supportEmail !== undefined) targetBrand.supportEmail = rawB.supportEmail;
          if (rawB.supportPhone !== undefined) targetBrand.supportPhone = rawB.supportPhone;
          if (rawB.ogTitle !== undefined) targetBrand.ogTitle = rawB.ogTitle;
          if (rawB.ogDescription !== undefined) targetBrand.ogDescription = rawB.ogDescription;
          if (rawB.ogImageUrl !== undefined) targetBrand.ogImageUrl = rawB.ogImageUrl;
          if (rawB.pageConfig && typeof rawB.pageConfig === 'object') {
            targetBrand.pageConfig = { ...(targetBrand.pageConfig || {}), ...rawB.pageConfig };
          }
          targetBrand.isActive = rawB.isActive !== undefined ? Boolean(rawB.isActive) : targetBrand.isActive;
          targetBrand.currentTemplateId = ensureTemplateForBrand(targetBrand, bundleTpl, true);
          targetBrand.updatedAt = nowIso;
          brandsUpdated++;
        } else {
          // Ensure template exists even if brand was already present
          if (!targetBrand.currentTemplateId) {
            targetBrand.currentTemplateId = ensureTemplateForBrand(targetBrand, bundleTpl, false);
          }
        }

        if (rawB.id) brandIdMap.set(String(rawB.id), targetBrand);
        brandSlugMap.set(cleanSlug, targetBrand);
      }
    }

    // 2. Also auto-provision any brand referenced on links (supports v1 backups too!)
    for (const rawL of incomingLinks) {
      if (!rawL) continue;
      const slugRaw = String(rawL.brandSlug || '').trim().toLowerCase();
      const nameRaw = String(rawL.brandName || '').trim();
      if (!slugRaw && !nameRaw) continue;
      const cleanSlug =
        (slugRaw || nameRaw)
          .toLowerCase()
          .replace(/[^a-z0-9-_]/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-|-$/g, '') || '';
      if (!cleanSlug) continue;

      if (
        (rawL.brandId && brandIdMap.has(String(rawL.brandId))) ||
        brandSlugMap.has(cleanSlug)
      ) {
        continue;
      }

      const existingBySlugOrName = brands.find(
        (b) =>
          b.slug.toLowerCase() === cleanSlug ||
          (nameRaw && b.name.toLowerCase() === nameRaw.toLowerCase())
      );
      if (existingBySlugOrName) {
        if (rawL.brandId) brandIdMap.set(String(rawL.brandId), existingBySlugOrName);
        brandSlugMap.set(cleanSlug, existingBySlugOrName);
        continue;
      }

      const newBrand: Brand = {
        id: 'brand_' + crypto.randomBytes(6).toString('hex'),
        name: nameRaw || cleanSlug.toUpperCase(),
        slug: cleanSlug,
        logoUrl: rawL.brandLogo || '',
        primaryColor: '#0f766e',
        secondaryColor: '#14b8a6',
        backgroundColor: '#f0fdfa',
        buttonColor: '#0f766e',
        buttonText: 'PAY NOW',
        supportEmail: '',
        supportPhone: '',
        isActive: true,
        currentTemplateId: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      newBrand.currentTemplateId = ensureTemplateForBrand(newBrand, undefined, false);
      brands.push(newBrand);
      brandsCreated++;
      if (rawL.brandId) brandIdMap.set(String(rawL.brandId), newBrand);
      brandSlugMap.set(cleanSlug, newBrand);
    }
  }

  // Step B: Restore / Create Gateway Accounts (including Manual UPI / QR settings & credentials)
  const gatewayIdMap = new Map<string, GatewayAccount>();
  const gatewayNameMap = new Map<string, GatewayAccount>();

  if (gatewayMode === 'auto_restore' && Array.isArray(incomingGateways)) {
    for (const rawG of incomingGateways) {
      if (!rawG || !rawG.name) continue;
      const normName = String(rawG.name).trim().toLowerCase();
      let targetGw = gateways.find(
        (g) => g.id === rawG.id || (g.name.trim().toLowerCase() === normName && g.adapter === rawG.adapter)
      );

      if (!targetGw && canManageGateways) {
        const newGwId =
          rawG.id && !gateways.some((g) => g.id === rawG.id)
            ? String(rawG.id)
            : 'gw_' + crypto.randomBytes(6).toString('hex');
        targetGw = {
          id: newGwId,
          name: String(rawG.name).trim(),
          adapter: rawG.adapter || 'eaglepay',
          mchId: String(rawG.mchId || ''),
          mchKey: String(rawG.mchKey || ''),
          baseUrl: String(rawG.baseUrl || ''),
          isSandbox: Boolean(rawG.isSandbox),
          tradeType: String(rawG.tradeType || 'INRUPI'),
          notifyUrl: String(rawG.notifyUrl || '/webhooks/eaglepay'),
          returnUrl: String(rawG.returnUrl || ''),
          isActive: rawG.isActive !== undefined ? Boolean(rawG.isActive) : true,
          extraConfig: rawG.extraConfig || undefined,
          createdAt: rawG.createdAt || nowIso,
          updatedAt: nowIso,
        };
        gateways.push(targetGw);
        gatewaysCreated++;
      } else if (targetGw && syncExistingGateways && canManageGateways) {
        targetGw.mchId = rawG.mchId !== undefined ? String(rawG.mchId) : targetGw.mchId;
        if (rawG.mchKey) targetGw.mchKey = String(rawG.mchKey);
        if (rawG.baseUrl !== undefined) targetGw.baseUrl = String(rawG.baseUrl);
        if (rawG.tradeType !== undefined) targetGw.tradeType = String(rawG.tradeType);
        if (rawG.isSandbox !== undefined) targetGw.isSandbox = Boolean(rawG.isSandbox);
        if (rawG.isActive !== undefined) targetGw.isActive = Boolean(rawG.isActive);
        if (rawG.extraConfig !== undefined) targetGw.extraConfig = rawG.extraConfig;
        targetGw.updatedAt = nowIso;
        gatewaysUpdated++;
      }

      if (targetGw) {
        if (rawG.id) gatewayIdMap.set(String(rawG.id), targetGw);
        gatewayNameMap.set(normName, targetGw);
      }
    }
  }

  // Step C: Optional Notice Templates & Home Page Config Restoration
  if (restoreNoticeTemplates && Array.isArray(incomingNoticeTemplates) && incomingNoticeTemplates.length > 0 && isPrivileged) {
    const existingNotices = Database.getNoticeTemplates();
    for (const rawN of incomingNoticeTemplates) {
      if (!rawN || !rawN.name || !rawN.content) continue;
      const existingIdx = existingNotices.findIndex(
        (n) => n.id === rawN.id || n.name.toLowerCase() === String(rawN.name).trim().toLowerCase()
      );
      if (existingIdx === -1) {
        const entry: NoticeTemplate = {
          id: rawN.id && !existingNotices.some((n) => n.id === rawN.id) ? String(rawN.id) : 'ntpl_' + crypto.randomBytes(5).toString('hex'),
          name: String(rawN.name).trim(),
          description: String(rawN.description || ''),
          content: String(rawN.content),
          isDefault: false,
          createdAt: rawN.createdAt || nowIso,
          updatedAt: nowIso,
        };
        existingNotices.push(entry);
        noticeTemplatesRestored++;
      } else if (duplicateStrategy === 'overwrite') {
        existingNotices[existingIdx] = {
          ...existingNotices[existingIdx],
          description: String(rawN.description || existingNotices[existingIdx].description),
          content: String(rawN.content),
          updatedAt: nowIso,
        };
        noticeTemplatesRestored++;
      }
    }
    Database.saveNoticeTemplates(existingNotices);
  }

  if (restoreHomeConfig && isPrivileged && (incomingHomeConfig || incomingSiteDefaults)) {
    const settings = Database.getSystemSettings();
    if (incomingHomeConfig && typeof incomingHomeConfig === 'object') {
      settings.homePageConfig = {
        ...DEFAULT_HOME_PAGE_CONFIG,
        ...(settings.homePageConfig || {}),
        ...incomingHomeConfig,
      };
    }
    if (incomingSiteDefaults && typeof incomingSiteDefaults === 'object') {
      if (incomingSiteDefaults.siteName) settings.siteName = String(incomingSiteDefaults.siteName);
      if (incomingSiteDefaults.defaultCurrency) settings.defaultCurrency = String(incomingSiteDefaults.defaultCurrency);
      if (incomingSiteDefaults.defaultExpiryHours) settings.defaultExpiryHours = Number(incomingSiteDefaults.defaultExpiryHours) || settings.defaultExpiryHours;
      if (incomingSiteDefaults.defaultOgTitle !== undefined) settings.defaultOgTitle = incomingSiteDefaults.defaultOgTitle;
      if (incomingSiteDefaults.defaultOgDescription !== undefined) settings.defaultOgDescription = incomingSiteDefaults.defaultOgDescription;
      if (incomingSiteDefaults.defaultOgImageUrl !== undefined) settings.defaultOgImageUrl = incomingSiteDefaults.defaultOgImageUrl;
      if (incomingSiteDefaults.featureFlags) settings.featureFlags = { ...FeatureService.getFeatureFlags(), ...incomingSiteDefaults.featureFlags };
      if (incomingSiteDefaults.alertsConfig) settings.alertsConfig = { ...FeatureService.getAlertsConfig(), ...incomingSiteDefaults.alertsConfig };
      if (incomingSiteDefaults.executiveConfig) settings.executiveConfig = { ...FeatureService.getExecutiveConfig(), ...incomingSiteDefaults.executiveConfig };
      if (incomingSiteDefaults.autoApproveBankUtrMatch !== undefined) settings.autoApproveBankUtrMatch = Boolean(incomingSiteDefaults.autoApproveBankUtrMatch);
    }
    Database.saveSystemSettings(settings);
    homeConfigRestored = true;
  }

  if (brands.length === 0) {
    res.status(400).json({ success: false, error: 'At least one Brand must exist before importing payment links.' });
    return;
  }
  if (gateways.length === 0) {
    res.status(400).json({ success: false, error: 'At least one Gateway Account must exist before importing payment links.' });
    return;
  }

  const fallbackBrand =
    (targetBrandId && brands.find((b) => b.id === targetBrandId)) ||
    brands.find((b) => b.isActive) ||
    brands[0];

  const fallbackGateway =
    (targetGatewayAccountId && gateways.find((g) => g.id === targetGatewayAccountId)) ||
    gateways.find((g) => g.isActive && !g.isSandbox) ||
    gateways.find((g) => g.isActive) ||
    gateways[0];

  const adminIdSet = new Set(admins.map((a) => a.id));
  const linkByToken = new Map<string, number>();
  const linkByOrder = new Map<string, number>();
  existingLinks.forEach((l, idx) => {
    linkByToken.set(l.token.toUpperCase(), idx);
    linkByOrder.set(l.merchantOrderNo.toUpperCase(), idx);
  });

  const cleanMobile = (m?: string) => (m || '').replace(/\D/g, '').slice(-10);

  let importedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let customersCreated = 0;
  const errors: string[] = [];

  const extendMs = Number(extendExpiryHours) > 0 ? Number(extendExpiryHours) * 3600 * 1000 : 0;

  for (let i = 0; i < incomingLinks.length; i++) {
    const raw = incomingLinks[i];
    if (!raw || typeof raw !== 'object') {
      errors.push(`Row ${i + 1}: Invalid record object.`);
      continue;
    }

    const token = String(raw.token || '').trim() || 'PAY' + crypto.randomBytes(3).toString('hex').toUpperCase();
    const merchantOrderNo =
      String(raw.merchantOrderNo || '').trim() ||
      `ORD-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const amountNum = Number(raw.amount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      errors.push(`Row ${i + 1} (${token}): Invalid payable amount.`);
      continue;
    }

    // 1. Resolve or upsert Customer
    const custData = raw.customer && typeof raw.customer === 'object' ? raw.customer : {};
    const custFullName = String(custData.fullName || raw.customerName || 'Valued Customer').trim();
    const custMobileRaw = String(custData.mobile || raw.customerMobile || '').trim();
    const custEmail = String(custData.email || raw.customerEmail || '').trim();
    const normMobile = cleanMobile(custMobileRaw);

    let resolvedCustomer: Customer | undefined = existingCustomers.find(
      (c) =>
        (raw.customerId && c.id === raw.customerId) ||
        (custData.id && c.id === custData.id) ||
        (normMobile && normMobile.length >= 8 && cleanMobile(c.mobile) === normMobile)
    );

    if (!resolvedCustomer) {
      resolvedCustomer = {
        id: 'cust_' + crypto.randomBytes(6).toString('hex'),
        fullName: custFullName || 'Valued Customer',
        mobile: custMobileRaw || '0000000000',
        email: custEmail || (normMobile ? `${normMobile}@customer.portal` : ''),
        panNumber: custData.panNumber || raw.panNumber || undefined,
        bankAccount: custData.bankAccount || raw.bankAccount || undefined,
        executiveName: custData.executiveName || raw.executiveName || undefined,
        address: custData.address || undefined,
        city: custData.city || undefined,
        state: custData.state || undefined,
        pincode: custData.pincode || undefined,
        externalReference: custData.externalReference || raw.externalReference || undefined,
        businessReference: custData.businessReference || undefined,
        notes: custData.notes || undefined,
        createdByAdminId: req.adminUser!.id,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      existingCustomers.unshift(resolvedCustomer);
      customersCreated++;
    } else {
      if (!resolvedCustomer.panNumber && (custData.panNumber || raw.panNumber)) {
        resolvedCustomer.panNumber = custData.panNumber || raw.panNumber;
      }
      if (!resolvedCustomer.bankAccount && (custData.bankAccount || raw.bankAccount)) {
        resolvedCustomer.bankAccount = custData.bankAccount || raw.bankAccount;
      }
      if (!resolvedCustomer.executiveName && (custData.executiveName || raw.executiveName)) {
        resolvedCustomer.executiveName = custData.executiveName || raw.executiveName;
      }
      if (!resolvedCustomer.address && custData.address) resolvedCustomer.address = custData.address;
      if (!resolvedCustomer.city && custData.city) resolvedCustomer.city = custData.city;
      if (!resolvedCustomer.state && custData.state) resolvedCustomer.state = custData.state;
      if (!resolvedCustomer.pincode && custData.pincode) resolvedCustomer.pincode = custData.pincode;
      resolvedCustomer.updatedAt = nowIso;
    }

    // 2. Resolve Brand
    let resolvedBrand = fallbackBrand;
    if (brandMode !== 'override') {
      const slugKey = String(raw.brandSlug || '')
        .toLowerCase()
        .replace(/[^a-z0-9-_]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
      const mapped =
        (raw.brandId && brandIdMap.get(String(raw.brandId))) ||
        (slugKey && brandSlugMap.get(slugKey));
      if (mapped) {
        resolvedBrand = mapped;
      } else {
        const matchedBrand = brands.find(
          (b) =>
            (raw.brandId && b.id === raw.brandId) ||
            (raw.brandSlug && b.slug.toLowerCase() === String(raw.brandSlug).toLowerCase()) ||
            (raw.brandName && b.name.toLowerCase() === String(raw.brandName).toLowerCase())
        );
        if (matchedBrand) resolvedBrand = matchedBrand;
      }
    }

    // 3. Resolve Gateway Account
    let resolvedGateway = fallbackGateway;
    if (gatewayMode !== 'override') {
      const mappedGw =
        (raw.gatewayAccountId && gatewayIdMap.get(String(raw.gatewayAccountId))) ||
        (raw.gatewayName && gatewayNameMap.get(String(raw.gatewayName).trim().toLowerCase()));
      if (mappedGw) {
        resolvedGateway = mappedGw;
      } else {
        const matchedGateway = gateways.find(
          (g) =>
            (raw.gatewayAccountId && g.id === raw.gatewayAccountId) ||
            (raw.gatewayName && g.name.toLowerCase() === String(raw.gatewayName).toLowerCase())
        );
        if (matchedGateway) resolvedGateway = matchedGateway;
      }
    }

    // 4. Compute Expiry
    let expiresAt = raw.expiresAt && !isNaN(new Date(raw.expiresAt).getTime())
      ? new Date(raw.expiresAt).toISOString()
      : new Date(Date.now() + 72 * 3600 * 1000).toISOString();

    const statusValue: PaymentStatus = (['CREATED', 'PENDING', 'PROCESSING', 'PARTIALLY_PAID', 'SUCCESS', 'FAILED', 'EXPIRED', 'REVIEW_REQUIRED'].includes(raw.status)
      ? raw.status
      : 'CREATED') as PaymentStatus;

    if (extendMs > 0 && statusValue !== 'SUCCESS') {
      const baseTime = Math.max(Date.now(), new Date(expiresAt).getTime());
      expiresAt = new Date(baseTime + extendMs).toISOString();
    }

    const existingIdx =
      linkByToken.get(token.toUpperCase()) ?? linkByOrder.get(merchantOrderNo.toUpperCase());

    const roundedAmount = Math.round(amountNum * 100) / 100;
    const creatorId = raw.createdByAdminId && adminIdSet.has(raw.createdByAdminId)
      ? raw.createdByAdminId
      : req.adminUser!.id;

    const rawInstallments = Array.isArray(raw.installments) ? raw.installments : undefined;
    const paidFromInstallments = rawInstallments
      ? Math.round(rawInstallments.filter((x: any) => x.status === 'SUCCESS').reduce((s: number, x: any) => s + (Number(x.amount) || 0), 0) * 100) / 100
      : undefined;
    const importedPaid =
      raw.paidAmount !== undefined
        ? Math.round(Number(raw.paidAmount) * 100) / 100
        : paidFromInstallments !== undefined
          ? paidFromInstallments
          : statusValue === 'SUCCESS'
            ? roundedAmount
            : 0;
    const importedRemaining =
      raw.remainingAmount !== undefined
        ? Math.max(0, Math.round(Number(raw.remainingAmount) * 100) / 100)
        : Math.max(0, Math.round((roundedAmount - importedPaid) * 100) / 100);

    const importedLinkType = raw.linkType === 'settlement' ? 'settlement' : 'standard';
    const importedSettlementMeta =
      importedLinkType === 'settlement' && raw.settlementMeta
        ? PaymentOrchestrator.buildSettlementMeta({
            originalLoanAmount: Number(raw.settlementMeta.originalLoanAmount || roundedAmount),
            settlementAmount: Number(raw.settlementMeta.settlementAmount || roundedAmount),
            officerName: raw.settlementMeta.officerName,
            approvalRef: raw.settlementMeta.approvalRef,
            validUntil: raw.settlementMeta.validUntil,
            terms: raw.settlementMeta.terms,
            approvedAt: raw.settlementMeta.approvedAt,
          })
        : undefined;

    if (existingIdx !== undefined) {
      if (duplicateStrategy !== 'overwrite') {
        skippedCount++;
        continue;
      }

      const current = existingLinks[existingIdx];
      existingLinks[existingIdx] = {
        ...current,
        customerId: resolvedCustomer.id,
        brandId: resolvedBrand.id,
        gatewayAccountId: resolvedGateway.id,
        amount: roundedAmount,
        amountFormatted: roundedAmount.toFixed(2),
        currency: raw.currency || current.currency || 'INR',
        description: raw.description ?? current.description,
        loanOrderNumber: raw.loanOrderNumber ?? current.loanOrderNumber,
        repaymentDate: raw.repaymentDate ?? current.repaymentDate,
        loanAmount: raw.loanAmount !== undefined ? Number(raw.loanAmount) : current.loanAmount,
        disbursedAmount: raw.disbursedAmount !== undefined ? Number(raw.disbursedAmount) : current.disbursedAmount,
        loanTerm: raw.loanTerm ?? current.loanTerm,
        interestAmount: raw.interestAmount !== undefined ? Number(raw.interestAmount) : current.interestAmount,
        overdueFeeAmount: raw.overdueFeeAmount !== undefined ? Number(raw.overdueFeeAmount) : current.overdueFeeAmount,
        panNumber: raw.panNumber ?? current.panNumber,
        bankAccount: raw.bankAccount ?? current.bankAccount,
        executiveName: raw.executiveName ?? current.executiveName,
        externalReference: raw.externalReference ?? current.externalReference,
        linkType: importedLinkType,
        settlementMeta: importedSettlementMeta ?? current.settlementMeta,
        allowPartialPayment: raw.allowPartialPayment !== undefined ? Boolean(raw.allowPartialPayment) : current.allowPartialPayment,
        minPartialAmount: raw.minPartialAmount !== undefined ? Number(raw.minPartialAmount) : current.minPartialAmount,
        paidAmount: importedPaid,
        remainingAmount: importedRemaining,
        installments: rawInstallments ?? current.installments,
        ogTitle: raw.ogTitle ?? current.ogTitle,
        ogDescription: raw.ogDescription ?? current.ogDescription,
        ogImageUrl: raw.ogImageUrl ?? current.ogImageUrl,
        status: statusValue === 'EXPIRED' && extendMs > 0 ? (importedPaid > 0 ? 'PARTIALLY_PAID' : 'CREATED') : statusValue,
        isEnabled: raw.isEnabled !== undefined ? Boolean(raw.isEnabled) : current.isEnabled,
        expiresAt,
        updatedAt: nowIso,
      };
      updatedCount++;
      continue;
    }

    const newLink: PaymentLink = {
      id: 'plink_' + crypto.randomBytes(6).toString('hex'),
      token,
      customerId: resolvedCustomer.id,
      brandId: resolvedBrand.id,
      gatewayAccountId: resolvedGateway.id,
      amount: roundedAmount,
      amountFormatted: roundedAmount.toFixed(2),
      currency: raw.currency || 'INR',
      description: raw.description || `${resolvedBrand.name} Repayment`,
      loanOrderNumber: raw.loanOrderNumber || merchantOrderNo,
      repaymentDate: raw.repaymentDate || undefined,
      loanAmount: raw.loanAmount !== undefined ? Number(raw.loanAmount) : undefined,
      disbursedAmount: raw.disbursedAmount !== undefined ? Number(raw.disbursedAmount) : undefined,
      loanTerm: raw.loanTerm || undefined,
      interestAmount: raw.interestAmount !== undefined ? Number(raw.interestAmount) : undefined,
      overdueFeeAmount: raw.overdueFeeAmount !== undefined ? Number(raw.overdueFeeAmount) : undefined,
      panNumber: raw.panNumber || resolvedCustomer.panNumber || undefined,
      bankAccount: raw.bankAccount || resolvedCustomer.bankAccount || undefined,
      executiveName: raw.executiveName || resolvedCustomer.executiveName || undefined,
      externalReference: raw.externalReference || undefined,
      linkType: importedLinkType,
      settlementMeta: importedSettlementMeta,
      allowPartialPayment: Boolean(raw.allowPartialPayment),
      minPartialAmount: raw.minPartialAmount ? Number(raw.minPartialAmount) : undefined,
      paidAmount: importedPaid,
      remainingAmount: importedRemaining,
      installments: rawInstallments || [],
      ogTitle: raw.ogTitle || undefined,
      ogDescription: raw.ogDescription || undefined,
      ogImageUrl: raw.ogImageUrl || undefined,
      merchantOrderNo,
      gatewayOrderNo: raw.gatewayOrderNo || undefined,
      gatewayPayUrl: raw.gatewayPayUrl || undefined,
      status: statusValue === 'EXPIRED' && extendMs > 0 ? (importedPaid > 0 ? 'PARTIALLY_PAID' : 'CREATED') : statusValue,
      isEnabled: raw.isEnabled !== undefined ? Boolean(raw.isEnabled) : true,
      expiresAt,
      paidAt: raw.paidAt || undefined,
      viewCount: Number(raw.viewCount) || 0,
      clickCount: Number(raw.clickCount) || 0,
      createdByAdminId: creatorId,
      createdAt: raw.createdAt && !isNaN(new Date(raw.createdAt).getTime()) ? raw.createdAt : nowIso,
      updatedAt: nowIso,
    };

    existingLinks.unshift(newLink);
    linkByToken.set(newLink.token.toUpperCase(), 0);
    linkByOrder.set(newLink.merchantOrderNo.toUpperCase(), 0);

    const histEntry: PaymentStatusHistory = {
      id: 'psh_' + crypto.randomBytes(5).toString('hex'),
      paymentLinkId: newLink.id,
      previousStatus: newLink.status,
      newStatus: newLink.status,
      source: 'ADMIN_OVERRIDE',
      reason: 'Imported via Multi-Brand Backup Migration',
      actor: req.adminUser!.username,
      createdAt: nowIso,
    };
    history.unshift(histEntry);
    importedCount++;
  }

  if (brandsCreated > 0 || brandsUpdated > 0) Database.saveBrands(brands);
  if (templatesRestored > 0) {
    Database.saveTemplates(templates);
    Database.saveTemplateVersions(templateVersions);
  }
  if (gatewaysCreated > 0 || gatewaysUpdated > 0) Database.saveGatewayAccounts(gateways);

  Database.saveCustomers(existingCustomers);
  Database.savePaymentLinks(existingLinks);
  Database.savePaymentStatusHistory(history);

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'PAYMENT_LINKS_BULK_IMPORTED',
    entityType: 'PAYMENT_LINK',
    details: `Imported ${importedCount} new, updated ${updatedCount}, skipped ${skippedCount} link(s); ${brandsCreated} brand(s) created, ${brandsUpdated} updated, ${templatesRestored} template(s) restored, ${gatewaysCreated} gateway(s) created, ${customersCreated} customer(s) created`,
  });

  res.json({
    success: true,
    importedCount,
    updatedCount,
    skippedCount,
    customersCreated,
    brandsCreated,
    brandsUpdated,
    templatesRestored,
    gatewaysCreated,
    gatewaysUpdated,
    noticeTemplatesRestored,
    homeConfigRestored,
    failedCount: errors.length,
    errors: errors.slice(0, 20),
  });
});

// GET /api/payment-links/:id
paymentLinkRouter.get('/:id', requireAuth('read_only'), (req: AuthenticatedRequest, res: Response): void => {
  const links = Database.getPaymentLinks();
  const link = links.find((l) => l.id === req.params.id || l.token === req.params.id);

  if (!link) {
    res.status(404).json({ success: false, error: 'Payment link not found.' });
    return;
  }

  const isPrivileged = ['super_admin', 'admin', 'manager'].includes(req.adminUser!.role);
  if (!isPrivileged && link.createdByAdminId !== req.adminUser!.id) {
    res.status(403).json({ success: false, error: 'Access denied. You can only view payment links created by you.' });
    return;
  }

  const allCustomers = Database.getCustomers();
  const allLinks = Database.getPaymentLinks();
  const customer = allCustomers.find((c) => c.id === link.customerId);
  const brand = Database.getBrands().find((b) => b.id === link.brandId);
  const gateway = Database.getGatewayAccounts().find((g) => g.id === link.gatewayAccountId);
  const history = Database.getPaymentStatusHistory().filter((h) => h.paymentLinkId === link.id);
  const transactions = Database.getTransactions().filter((t) => t.paymentLinkId === link.id);
  const creator = Database.getAdmins().find((a) => a.id === link.createdByAdminId);
  const dpdInfo = DpdService.calculateForLink(link);
  const riskAssessment = RiskService.assessPaymentLink(link, customer, allCustomers, allLinks);
  const urls = computeLinkUrls(link, brand);

  res.json({
    success: true,
    link: {
      ...link,
      customer,
      brand,
      gateway,
      gatewayAdapter: gateway?.adapter || 'eaglepay',
      history,
      transactions,
      createdByName: creator?.name || creator?.username || 'Administrator',
      createdByUsername: creator?.username || 'admin',
      dpdInfo,
      riskAssessment,
      ...urls,
    },
  });
});

// POST /api/payment-links
paymentLinkRouter.post('/', requireAuth(['operator', 'link_creator']), (req: AuthenticatedRequest, res: Response): void => {
  const {
    customerId,
    customerName,
    customerMobile,
    customerEmail,
    panNumber,
    bankAccount,
    executiveName,
    loanOrderNumber,
    repaymentDate,
    dueDate,
    loanAmount,
    disbursedAmount,
    loanTerm,
    interestAmount,
    overdueFeeAmount,
    dpdWaived,
    dpdOverrideDays,
    brandId,
    gatewayAccountId,
    amount,
    description,
    externalReference,
    expiresInHours,
    ogTitle,
    ogDescription,
    ogImageUrl,
    linkType,
    settlementMeta,
    allowPartialPayment,
    minPartialAmount,
  } = req.body;

  const parseOptNum = (v: unknown): number | undefined => {
    if (v === undefined || v === null || String(v).trim() === '') return undefined;
    const n = parseFloat(String(v));
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  };

  const result = PaymentOrchestrator.createPaymentLink({
    customerId,
    customerName,
    customerMobile,
    customerEmail,
    panNumber,
    bankAccount,
    executiveName,
    loanOrderNumber,
    repaymentDate,
    dueDate,
    loanAmount: parseOptNum(loanAmount),
    disbursedAmount: parseOptNum(disbursedAmount),
    loanTerm: loanTerm ? String(loanTerm).trim() : undefined,
    interestAmount: parseOptNum(interestAmount),
    overdueFeeAmount: parseOptNum(overdueFeeAmount),
    dpdWaived: Boolean(dpdWaived),
    dpdOverrideDays:
      dpdOverrideDays !== undefined && dpdOverrideDays !== '' ? Number(dpdOverrideDays) : undefined,
    brandId,
    gatewayAccountId,
    amount: parseFloat(amount),
    description,
    externalReference,
    expiresInHours: expiresInHours ? parseInt(expiresInHours, 10) : undefined,
    adminId: req.adminUser!.id,
    ogTitle,
    ogDescription,
    ogImageUrl,
    linkType,
    settlementMeta,
    allowPartialPayment: Boolean(allowPartialPayment),
    minPartialAmount: minPartialAmount ? parseFloat(minPartialAmount) : undefined,
  });

  if (!result.success || !result.link) {
    const statusCode = result.error?.includes('disabled in Admin') ? 403 : 400;
    res.status(statusCode).json({ success: false, error: result.error || 'Failed to generate payment link' });
    return;
  }

  const createdLink = result.link;
  const brand = Database.getBrands().find((b) => b.id === createdLink.brandId);
  const customer = Database.getCustomers().find((c) => c.id === createdLink.customerId);
  const urls = computeLinkUrls(createdLink, brand);
  const enrichedLink = {
    ...createdLink,
    customerName: customer?.fullName || customerName || 'Customer',
    customerMobile: customer?.mobile || customerMobile || '',
    brandName: brand?.name || 'Loan Services',
    brandSlug: brand?.slug || 'pay',
    dpdInfo: DpdService.calculateForLink(createdLink),
    ...urls,
  };

  res.status(201).json({ success: true, link: enrichedLink });
});

// POST /api/payment-links/bulk-create (Bulk Excel/CSV rows to payment links)
paymentLinkRouter.post('/bulk-create', requireAuth(['operator', 'link_creator']), (req: AuthenticatedRequest, res: Response): void => {
  const { rows, defaultBrandId, defaultGatewayAccountId, defaultExpiresInHours = 72 } = req.body || {};
  if (!Array.isArray(rows) || rows.length === 0) {
    res.status(400).json({ success: false, error: 'Please provide at least one row to generate links.' });
    return;
  }
  if (rows.length > 500) {
    res.status(400).json({ success: false, error: 'Maximum 500 rows per batch upload.' });
    return;
  }

  const brands = Database.getBrands();
  const gateways = Database.getGatewayAccounts();
  const fallbackBrand =
    (defaultBrandId && brands.find((b) => b.id === defaultBrandId && b.isActive)) ||
    brands.find((b) => b.isActive) ||
    brands[0];
  const fallbackGw =
    (defaultGatewayAccountId && gateways.find((g) => g.id === defaultGatewayAccountId && g.isActive)) ||
    gateways.find((g) => g.isActive && g.adapter === 'manual') ||
    gateways.find((g) => g.isActive) ||
    gateways[0];

  if (!fallbackBrand || !fallbackGw) {
    res.status(400).json({ success: false, error: 'Active brand and gateway account are required.' });
    return;
  }

  const created: any[] = [];
  const errors: Array<{ rowIndex: number; customerName?: string; error: string }> = [];

  rows.forEach((rawRow: any, idx: number) => {
    const r = rawRow || {};
    const custName = String(r.customerName || r.fullName || r.name || '').trim();
    const custMobile = String(r.customerMobile || r.mobile || r.phone || '').trim();
    const rawAmt = parseFloat(String(r.amount || r.payableAmount || '0'));

    if (!custName || !custMobile || !Number.isFinite(rawAmt) || rawAmt <= 0) {
      errors.push({
        rowIndex: idx + 1,
        customerName: custName || undefined,
        error: 'Missing valid customerName, customerMobile, or positive amount.',
      });
      return;
    }

    let brand = fallbackBrand;
    const brandHint = String(r.brandSlug || r.brandName || r.brand || '').trim().toLowerCase();
    if (brandHint) {
      const matched = brands.find(
        (b) => b.isActive && (b.slug.toLowerCase() === brandHint || b.name.toLowerCase() === brandHint)
      );
      if (matched) brand = matched;
    }

    let gateway = fallbackGw;
    const gwHint = String(r.gatewayName || r.gateway || '').trim().toLowerCase();
    if (gwHint) {
      const matchedGw = gateways.find(
        (g) => g.isActive && (g.name.toLowerCase() === gwHint || g.adapter.toLowerCase() === gwHint)
      );
      if (matchedGw) gateway = matchedGw;
    }

    const linkType = String(r.linkType || 'standard').toLowerCase() === 'settlement' ? 'settlement' : 'standard';
    const origLoanAmt = parseFloat(String(r.originalLoanAmount || rawAmt));

    const result = PaymentOrchestrator.createPaymentLink({
      customerName: custName,
      customerMobile: custMobile,
      customerEmail: r.customerEmail || r.email,
      panNumber: r.panNumber || r.pan,
      bankAccount: r.bankAccount,
      executiveName: r.executiveName || r.executive,
      loanOrderNumber: r.loanOrderNumber || r.loanNo,
      repaymentDate: r.repaymentDate,
      dueDate: r.dueDate,
      loanAmount: r.loanAmount !== undefined && String(r.loanAmount).trim() !== '' ? parseFloat(String(r.loanAmount)) : undefined,
      disbursedAmount: r.disbursedAmount !== undefined && String(r.disbursedAmount).trim() !== '' ? parseFloat(String(r.disbursedAmount)) : undefined,
      loanTerm: r.loanTerm ? String(r.loanTerm).trim() : undefined,
      interestAmount: r.interestAmount !== undefined && String(r.interestAmount).trim() !== '' ? parseFloat(String(r.interestAmount)) : undefined,
      overdueFeeAmount: r.overdueFeeAmount !== undefined && String(r.overdueFeeAmount).trim() !== '' ? parseFloat(String(r.overdueFeeAmount)) : undefined,
      brandId: brand.id,
      gatewayAccountId: gateway.id,
      amount: rawAmt,
      description: r.description,
      expiresInHours: Number(r.expiresInHours) || Number(defaultExpiresInHours) || 72,
      adminId: req.adminUser!.id,
      linkType,
      settlementMeta:
        linkType === 'settlement'
          ? {
              originalLoanAmount: Number.isFinite(origLoanAmt) && origLoanAmt >= rawAmt ? origLoanAmt : rawAmt,
              settlementAmount: rawAmt,
              officerName: r.executiveName || r.executive,
            }
          : undefined,
      allowPartialPayment:
        r.allowPartialPayment === true ||
        String(r.allowPartialPayment || '').toLowerCase() === 'true' ||
        String(r.allowPartialPayment || '').toLowerCase() === 'yes',
      minPartialAmount: r.minPartialAmount ? parseFloat(String(r.minPartialAmount)) : undefined,
    });

    if (!result.success || !result.link) {
      errors.push({
        rowIndex: idx + 1,
        customerName: custName,
        error: result.error || 'Row creation failed.',
      });
    } else {
      const urls = computeLinkUrls(result.link, brand);
      created.push({
        token: result.link.token,
        shortCode: result.link.shortCode,
        customerName: custName,
        customerMobile: custMobile,
        amountFormatted: result.link.amountFormatted,
        brandName: brand.name,
        ...urls,
      });
    }
  });

  res.status(201).json({
    success: true,
    createdCount: created.length,
    failedCount: errors.length,
    created,
    errors,
  });
});

// PUT /api/payment-links/:id
paymentLinkRouter.put('/:id', requireAuth(['operator', 'link_creator']), (req: AuthenticatedRequest, res: Response): void => {
  const { id } = req.params;
  const isPrivileged = ['super_admin', 'admin', 'manager'].includes(req.adminUser!.role);
  const {
    customerId,
    customerName,
    customerMobile,
    customerEmail,
    brandId,
    gatewayAccountId,
    merchantOrderNo,
    amount,
    description,
    loanOrderNumber,
    repaymentDate,
    dueDate,
    loanAmount,
    disbursedAmount,
    loanTerm,
    interestAmount,
    overdueFeeAmount,
    dpdWaived,
    dpdOverrideDays,
    panNumber,
    bankAccount,
    executiveName,
    externalReference,
    expiresAt,
    expiresInHours,
    isEnabled,
    ogTitle,
    ogDescription,
    ogImageUrl,
    ogImage,
    linkType,
    settlementMeta,
    allowPartialPayment,
    minPartialAmount,
  } = req.body || {};

  const links = Database.getPaymentLinks();
  const link = links.find((l) => l.id === id || l.token === id);

  if (!link) {
    res.status(404).json({ success: false, error: 'Payment link not found.' });
    return;
  }

  if (!isPrivileged && link.createdByAdminId !== req.adminUser!.id) {
    res.status(403).json({ success: false, error: 'Access denied. You can only edit payment links created by you.' });
    return;
  }

  const brands = Database.getBrands();
  const gateways = Database.getGatewayAccounts();
  const customers = Database.getCustomers();
  const history = Database.getPaymentStatusHistory();
  const nowIso = new Date().toISOString();
  const changeSummary: string[] = [];

  const isAlreadyPaid = link.status === 'SUCCESS';
  const flags = FeatureService.getFeatureFlags();

  if (linkType === 'settlement' && !flags.settlementModeEnabled) {
    res.status(403).json({ success: false, error: 'Loan Settlement (OTS) mode is disabled in Admin Settings.' });
    return;
  }
  if (allowPartialPayment === true && !flags.partialPaymentsEnabled) {
    res.status(403).json({ success: false, error: 'Partial / EMI Installment mode is disabled in Admin Feature Control.' });
    return;
  }

  // 1. Validate Amount (or settlementAmount)
  const effectiveInputAmount =
    linkType === 'settlement' && settlementMeta?.settlementAmount !== undefined
      ? settlementMeta.settlementAmount
      : amount;

  let nextAmount: number | undefined;
  if (effectiveInputAmount !== undefined && effectiveInputAmount !== null && String(effectiveInputAmount).trim() !== '') {
    const parsedAmount = parseFloat(String(effectiveInputAmount));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      res.status(400).json({ success: false, error: 'Payable amount must be a valid positive number greater than 0.' });
      return;
    }
    const rounded = Math.round(parsedAmount * 100) / 100;
    if (rounded !== link.amount) {
      if (isAlreadyPaid) {
        res.status(400).json({ success: false, error: 'Cannot change payable amount after payment is already SUCCESS.' });
        return;
      }
      if ((link.paidAmount || 0) > rounded) {
        res.status(400).json({
          success: false,
          error: `Payable amount ₹${rounded.toFixed(2)} cannot be less than already paid ₹${(link.paidAmount || 0).toFixed(2)}.`,
        });
        return;
      }
      nextAmount = rounded;
    }
  }

  // 2. Validate Gateway Account Switch
  let nextGatewayId: string | undefined;
  if (gatewayAccountId !== undefined && gatewayAccountId !== link.gatewayAccountId) {
    if (isAlreadyPaid) {
      res.status(400).json({ success: false, error: 'Cannot switch payment gateway after payment is already SUCCESS.' });
      return;
    }
    const targetGateway = gateways.find((g) => g.id === gatewayAccountId && g.isActive);
    if (!targetGateway) {
      res.status(400).json({ success: false, error: 'Selected payment gateway does not exist or is inactive.' });
      return;
    }
    if (targetGateway.adapter === 'manual' && !flags.manualGatewayGlobalEnabled) {
      res.status(403).json({ success: false, error: 'Manual UPI Gateway is globally disabled in Admin Feature Control.' });
      return;
    }
    nextGatewayId = targetGateway.id;
  }

  // 3. Validate Brand Switch
  if (brandId !== undefined && brandId !== link.brandId) {
    const targetBrand = brands.find((b) => b.id === brandId && b.isActive);
    if (!targetBrand) {
      res.status(400).json({ success: false, error: 'Selected brand does not exist or is inactive.' });
      return;
    }
    const prevBrand = brands.find((b) => b.id === link.brandId);
    link.brandId = targetBrand.id;
    changeSummary.push(`Brand: ${prevBrand?.name || 'N/A'} -> ${targetBrand.name}`);
  }

  // 4. Validate Merchant Order No Uniqueness if edited
  if (merchantOrderNo !== undefined) {
    const cleanOrd = String(merchantOrderNo).trim();
    if (!cleanOrd) {
      res.status(400).json({ success: false, error: 'Merchant Order No cannot be empty.' });
      return;
    }
    if (cleanOrd !== link.merchantOrderNo) {
      const conflict = links.find((l) => l.id !== link.id && l.merchantOrderNo.toUpperCase() === cleanOrd.toUpperCase());
      if (conflict) {
        res.status(400).json({ success: false, error: `Merchant Order No "${cleanOrd}" is already used by link ${conflict.token}.` });
        return;
      }
      changeSummary.push(`Order No: ${link.merchantOrderNo} -> ${cleanOrd}`);
      link.merchantOrderNo = cleanOrd;
    }
  }

  // 5. Apply Amount Update (and reset stale gateway checkout session so next initiation uses the new amount)
  if (nextAmount !== undefined) {
    const prevFormatted = link.amountFormatted;
    const prevStatus = link.status;
    link.amount = nextAmount;
    link.amountFormatted = nextAmount.toFixed(2);
    const paidSoFar = Math.round((link.paidAmount || 0) * 100) / 100;
    link.remainingAmount = Math.max(0, Math.round((nextAmount - paidSoFar) * 100) / 100);
    link.gatewayPayUrl = null;
    link.gatewayOrderNo = null;
    link.currentGatewayMchOrderNo = undefined;
    link.manualSubmission = undefined;
    if (link.remainingAmount <= 0.009 && paidSoFar > 0) {
      link.status = 'SUCCESS';
      link.paidAt = link.paidAt || nowIso;
    } else if (paidSoFar > 0) {
      link.status = 'PARTIALLY_PAID';
    } else if (prevStatus === 'PENDING' || prevStatus === 'FAILED' || prevStatus === 'REVIEW_REQUIRED') {
      link.status = 'CREATED';
    }
    changeSummary.push(`Amount: ₹${prevFormatted} -> ₹${link.amountFormatted}`);
  }

  // 6. Apply Gateway Switch (reset stale session URLs/orders/manual submission cleanly so customer hits new gateway)
  if (nextGatewayId !== undefined) {
    const oldGw = gateways.find((g) => g.id === link.gatewayAccountId);
    const newGw = gateways.find((g) => g.id === nextGatewayId);
    const prevStatus = link.status;
    link.gatewayAccountId = nextGatewayId;
    link.gatewayPayUrl = null;
    link.gatewayOrderNo = null;
    link.currentGatewayMchOrderNo = undefined;
    link.manualSubmission = undefined;
    if (prevStatus === 'PENDING' || prevStatus === 'FAILED' || prevStatus === 'REVIEW_REQUIRED') {
      link.status = 'CREATED';
    }
    changeSummary.push(`Gateway: ${oldGw?.name || 'N/A'} -> ${newGw?.name || 'N/A'}`);

    history.unshift({
      id: 'psh_' + crypto.randomBytes(6).toString('hex'),
      paymentLinkId: link.id,
      previousStatus: prevStatus,
      newStatus: link.status,
      source: 'ADMIN_OVERRIDE',
      reason: `Payment gateway switched from "${oldGw?.name || 'Unknown'}" to "${newGw?.name || 'Unknown'}"`,
      actor: req.adminUser!.username,
      createdAt: nowIso,
    });
  }

  // 7. Customer Reassignment or Inline Customer Update
  let customersDirty = false;
  if (customerId && customerId !== link.customerId) {
    const targetCustomer = customers.find((c) => c.id === customerId);
    if (!targetCustomer) {
      res.status(400).json({ success: false, error: 'Selected customer does not exist.' });
      return;
    }
    link.customerId = targetCustomer.id;
    changeSummary.push(`Customer switched to ${targetCustomer.fullName}`);
  } else if (customerName !== undefined || customerMobile !== undefined || customerEmail !== undefined) {
    const currentCustomer = customers.find((c) => c.id === link.customerId);
    const cleanName = customerName !== undefined ? String(customerName).trim() : currentCustomer?.fullName || '';
    const cleanMobile =
      customerMobile !== undefined ? String(customerMobile).replace(/[^0-9+]/g, '').trim() : currentCustomer?.mobile || '';
    const cleanEmail = customerEmail !== undefined ? String(customerEmail).trim().toLowerCase() : currentCustomer?.email || '';

    if (customerName !== undefined && !cleanName) {
      res.status(400).json({ success: false, error: 'Customer name cannot be empty.' });
      return;
    }
    if (customerMobile !== undefined && cleanMobile.length < 8) {
      res.status(400).json({ success: false, error: 'Please enter a valid customer mobile number (at least 8 digits).' });
      return;
    }

    const otherLinksUsingSameCustomer = links.some((l) => l.id !== link.id && l.customerId === link.customerId);
    const infoChanged =
      !currentCustomer ||
      (customerName !== undefined && cleanName !== currentCustomer.fullName) ||
      (customerMobile !== undefined && cleanMobile !== currentCustomer.mobile) ||
      (customerEmail !== undefined && cleanEmail !== (currentCustomer.email || ''));

    if (infoChanged) {
      if (otherLinksUsingSameCustomer) {
        // Isolate edit so other historical links for the old customer stay intact
        let matched = cleanMobile ? customers.find((c) => c.mobile === cleanMobile && c.fullName.toLowerCase() === cleanName.toLowerCase()) : undefined;
        if (!matched) {
          matched = {
            id: 'cust_' + crypto.randomBytes(6).toString('hex'),
            fullName: cleanName || currentCustomer?.fullName || 'Customer',
            mobile: cleanMobile || currentCustomer?.mobile || '0000000000',
            email: cleanEmail || (cleanMobile ? `${cleanMobile}@customer.portal` : currentCustomer?.email || ''),
            panNumber: panNumber !== undefined ? String(panNumber).trim() || undefined : currentCustomer?.panNumber,
            bankAccount: bankAccount !== undefined ? String(bankAccount).trim() || undefined : currentCustomer?.bankAccount,
            executiveName: executiveName !== undefined ? String(executiveName).trim() || undefined : currentCustomer?.executiveName,
            createdByAdminId: req.adminUser!.id,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          customers.unshift(matched);
        }
        link.customerId = matched.id;
      } else if (currentCustomer) {
        if (customerName !== undefined) currentCustomer.fullName = cleanName;
        if (customerMobile !== undefined) currentCustomer.mobile = cleanMobile;
        if (customerEmail !== undefined) currentCustomer.email = cleanEmail;
        currentCustomer.updatedAt = nowIso;
      }
      customersDirty = true;
      changeSummary.push(`Customer updated (${cleanName})`);
    }
  }

  // 8. KYC & Link Metadata Fields
  if (description !== undefined) link.description = String(description).trim();
  if (loanOrderNumber !== undefined) link.loanOrderNumber = String(loanOrderNumber).trim() || undefined;
  if (repaymentDate !== undefined) link.repaymentDate = String(repaymentDate).trim() || undefined;
  if (dueDate !== undefined) link.dueDate = String(dueDate).trim() || undefined;
  if (loanAmount !== undefined) {
    const n = parseFloat(String(loanAmount));
    link.loanAmount = loanAmount === '' || loanAmount === null || isNaN(n) ? undefined : Math.round(n * 100) / 100;
  }
  if (disbursedAmount !== undefined) {
    const n = parseFloat(String(disbursedAmount));
    link.disbursedAmount = disbursedAmount === '' || disbursedAmount === null || isNaN(n) ? undefined : Math.round(n * 100) / 100;
  }
  if (loanTerm !== undefined) link.loanTerm = String(loanTerm).trim() || undefined;
  if (interestAmount !== undefined) {
    const n = parseFloat(String(interestAmount));
    link.interestAmount = interestAmount === '' || interestAmount === null || isNaN(n) ? undefined : Math.round(n * 100) / 100;
  }
  if (overdueFeeAmount !== undefined) {
    const n = parseFloat(String(overdueFeeAmount));
    link.overdueFeeAmount = overdueFeeAmount === '' || overdueFeeAmount === null || isNaN(n) ? undefined : Math.round(n * 100) / 100;
  }
  if (dpdWaived !== undefined) link.dpdWaived = Boolean(dpdWaived);
  if (dpdOverrideDays !== undefined) {
    link.dpdOverrideDays =
      dpdOverrideDays === '' || dpdOverrideDays === null ? undefined : Number(dpdOverrideDays);
  }
  if (panNumber !== undefined) link.panNumber = String(panNumber).trim().toUpperCase() || undefined;
  if (bankAccount !== undefined) link.bankAccount = String(bankAccount).trim() || undefined;
  if (executiveName !== undefined) link.executiveName = String(executiveName).trim() || undefined;
  if (externalReference !== undefined) link.externalReference = String(externalReference).trim() || undefined;

  // Sync optional KYC onto the linked customer when appropriate
  const linkedCustomer = customers.find((c) => c.id === link.customerId);
  if (linkedCustomer) {
    if (panNumber !== undefined && String(panNumber).trim()) {
      linkedCustomer.panNumber = String(panNumber).trim().toUpperCase();
      customersDirty = true;
    }
    if (bankAccount !== undefined && String(bankAccount).trim()) {
      linkedCustomer.bankAccount = String(bankAccount).trim();
      customersDirty = true;
    }
    if (executiveName !== undefined && String(executiveName).trim()) {
      linkedCustomer.executiveName = String(executiveName).trim();
      customersDirty = true;
    }
  }

  // 9. Expiry & Link Enable Toggle
  if (expiresAt !== undefined && String(expiresAt).trim() !== '') {
    const parsedDate = new Date(expiresAt);
    if (isNaN(parsedDate.getTime())) {
      res.status(400).json({ success: false, error: 'Invalid expiry date/time format.' });
      return;
    }
    link.expiresAt = parsedDate.toISOString();
    if (parsedDate.getTime() > Date.now() && link.status === 'EXPIRED') {
      link.status = 'CREATED';
    }
    changeSummary.push('Expiry updated');
  } else if (expiresInHours !== undefined && expiresInHours !== null && String(expiresInHours).trim() !== '') {
    const hours = parseFloat(String(expiresInHours));
    if (!Number.isFinite(hours) || hours <= 0) {
      res.status(400).json({ success: false, error: 'Validity hours must be greater than zero.' });
      return;
    }
    link.expiresAt = new Date(Date.now() + hours * 3600 * 1000).toISOString();
    if (link.status === 'EXPIRED') {
      link.status = 'CREATED';
    }
    changeSummary.push(`Validity extended (+${hours}h)`);
  }

  if (isEnabled !== undefined) {
    link.isEnabled = Boolean(isEnabled);
  }

  // 10. WhatsApp / OpenGraph Social Preview & Link Type / Partial Payment Settings
  if (ogTitle !== undefined) link.ogTitle = ogTitle ? String(ogTitle).trim() : undefined;
  if (ogDescription !== undefined) link.ogDescription = ogDescription ? String(ogDescription).trim() : undefined;
  const resolvedOgImg = ogImageUrl !== undefined ? ogImageUrl : ogImage;
  if (resolvedOgImg !== undefined) {
    link.ogImageUrl = resolvedOgImg ? String(resolvedOgImg).trim() : undefined;
    link.ogImage = link.ogImageUrl;
  }

  if (linkType !== undefined) {
    if (linkType === 'settlement') {
      const origAmt = Number(settlementMeta?.originalLoanAmount || link.settlementMeta?.originalLoanAmount || link.amount);
      const settAmt = link.amount;
      if (origAmt < settAmt) {
        res.status(400).json({ success: false, error: 'Original loan amount must be greater than or equal to settlement amount.' });
        return;
      }
      link.linkType = 'settlement';
      link.settlementMeta = PaymentOrchestrator.buildSettlementMeta({
        originalLoanAmount: origAmt,
        settlementAmount: settAmt,
        officerName: settlementMeta?.officerName ?? link.settlementMeta?.officerName ?? link.executiveName,
        approvalRef: settlementMeta?.approvalRef ?? link.settlementMeta?.approvalRef,
        validUntil: settlementMeta?.validUntil ?? link.settlementMeta?.validUntil,
        terms: settlementMeta?.terms ?? link.settlementMeta?.terms,
        approvedAt: link.settlementMeta?.approvedAt,
      });
      changeSummary.push(`Settlement OTS (Orig ₹${origAmt.toFixed(2)})`);
    } else {
      link.linkType = 'standard';
      link.settlementMeta = undefined;
    }
  } else if (link.linkType === 'settlement' && settlementMeta) {
    const origAmt = Number(settlementMeta.originalLoanAmount || link.settlementMeta?.originalLoanAmount || link.amount);
    link.settlementMeta = PaymentOrchestrator.buildSettlementMeta({
      originalLoanAmount: origAmt,
      settlementAmount: link.amount,
      officerName: settlementMeta.officerName ?? link.settlementMeta?.officerName,
      approvalRef: settlementMeta.approvalRef ?? link.settlementMeta?.approvalRef,
      validUntil: settlementMeta.validUntil ?? link.settlementMeta?.validUntil,
      terms: settlementMeta.terms ?? link.settlementMeta?.terms,
      approvedAt: link.settlementMeta?.approvedAt,
    });
  }

  if (allowPartialPayment !== undefined) {
    link.allowPartialPayment = Boolean(allowPartialPayment && flags.partialPaymentsEnabled);
    changeSummary.push(`Partial Payment: ${link.allowPartialPayment ? 'Enabled' : 'Disabled'}`);
  }
  if (minPartialAmount !== undefined) {
    const parsedMin = parseFloat(String(minPartialAmount));
    if (Number.isFinite(parsedMin) && parsedMin > 0) {
      link.minPartialAmount = Math.min(link.amount, Math.round(parsedMin * 100) / 100);
    }
  }

  link.updatedAt = nowIso;

  if (customersDirty) Database.saveCustomers(customers);
  Database.savePaymentLinks(links);
  Database.savePaymentStatusHistory(history);

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'PAYMENT_LINK_UPDATED',
    entityType: 'PAYMENT_LINK',
    entityId: link.id,
    details:
      changeSummary.length > 0
        ? `Edited link ${link.token}: ${changeSummary.join(', ')}`
        : `Updated payment link ${link.token} details`,
  });

  const brand = brands.find((b) => b.id === link.brandId);
  const customer = customers.find((c) => c.id === link.customerId);
  const gateway = gateways.find((g) => g.id === link.gatewayAccountId);
  const creator = Database.getAdmins().find((a) => a.id === link.createdByAdminId);

  const urls = computeLinkUrls(link, brand);
  res.json({
    success: true,
    link: {
      ...link,
      customerName: customer?.fullName || 'Customer',
      customerMobile: customer?.mobile || '',
      customerEmail: customer?.email || '',
      brandName: brand?.name || 'Loan Services',
      brandSlug: brand?.slug || 'pay',
      brandLogo: brand?.logoUrl,
      gatewayName: gateway?.name || 'N/A',
      gatewayAdapter: gateway?.adapter || 'eaglepay',
      isExpired: new Date(link.expiresAt).getTime() < Date.now(),
      createdByName: creator?.name || creator?.username || 'Administrator',
      createdByUsername: creator?.username || 'admin',
      dpdInfo: DpdService.calculateForLink(link),
      ...urls,
    },
  });
});

// DELETE /api/payment-links/:id
paymentLinkRouter.delete('/:id', requireAuth(['operator', 'link_creator']), (req: AuthenticatedRequest, res: Response): void => {
  const { id } = req.params;
  const isPrivileged = ['super_admin', 'admin', 'manager'].includes(req.adminUser!.role);
  const links = Database.getPaymentLinks();
  const existing = links.find((l) => l.id === id || l.token === id);

  if (!existing) {
    res.status(404).json({ success: false, error: 'Payment link not found.' });
    return;
  }

  if (!isPrivileged && existing.createdByAdminId !== req.adminUser!.id) {
    res.status(403).json({ success: false, error: 'Access denied. You can only delete payment links created by you.' });
    return;
  }

  const filtered = links.filter((l) => l.id !== existing.id);
  Database.savePaymentLinks(filtered);

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'PAYMENT_LINK_DELETED',
    entityType: 'PAYMENT_LINK',
    entityId: existing.id,
    details: `Deleted payment link ${existing.token} (${existing.merchantOrderNo})`,
  });

  res.json({ success: true, message: 'Payment link deleted successfully.' });
});

// POST /api/payment-links/bulk-delete
paymentLinkRouter.post('/bulk-delete', requireAuth(['operator', 'link_creator']), (req: AuthenticatedRequest, res: Response): void => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) {
    res.status(400).json({ success: false, error: 'Array of link IDs is required.' });
    return;
  }

  const isPrivileged = ['super_admin', 'admin', 'manager'].includes(req.adminUser!.role);
  const idSet = new Set(ids);
  const links = Database.getPaymentLinks();

  // If not privileged, prevent deleting links that do not belong to current user
  const targetLinks = links.filter((l) => idSet.has(l.id) || idSet.has(l.token));
  if (!isPrivileged) {
    const hasOtherLinks = targetLinks.some((l) => l.createdByAdminId !== req.adminUser!.id);
    if (hasOtherLinks) {
      res.status(403).json({ success: false, error: 'Access denied. You can only bulk delete links you created.' });
      return;
    }
  }

  const filtered = links.filter((l) => !idSet.has(l.id) && !idSet.has(l.token));
  const deletedCount = links.length - filtered.length;

  Database.savePaymentLinks(filtered);

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'PAYMENT_LINK_BULK_DELETED',
    entityType: 'PAYMENT_LINK',
    details: `Bulk deleted ${deletedCount} payment links`,
  });

  res.json({ success: true, deletedCount, message: `Successfully deleted ${deletedCount} link(s).` });
});

// PATCH /api/payment-links/:id/toggle (Works on ALL statuses including SUCCESS/FAILED/EXPIRED without deleting)
paymentLinkRouter.patch('/:id/toggle', requireAuth('operator'), (req: AuthenticatedRequest, res: Response): void => {
  const isPrivileged = ['super_admin', 'admin', 'manager'].includes(req.adminUser!.role);
  const links = Database.getPaymentLinks();
  const link = links.find((l) => l.id === req.params.id || l.token === req.params.id);

  if (!link) {
    res.status(404).json({ success: false, error: 'Payment link not found.' });
    return;
  }

  if (!isPrivileged && link.createdByAdminId !== req.adminUser!.id) {
    res.status(403).json({ success: false, error: 'Access denied. You can only toggle payment links created by you.' });
    return;
  }

  const nextState = typeof req.body?.isEnabled === 'boolean' ? req.body.isEnabled : !link.isEnabled;
  link.isEnabled = nextState;
  link.updatedAt = new Date().toISOString();
  Database.savePaymentLinks(links);

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: link.isEnabled ? 'PAYMENT_LINK_ENABLED' : 'PAYMENT_LINK_DISABLED',
    entityType: 'PAYMENT_LINK',
    entityId: link.id,
    details: `${link.isEnabled ? 'Activated' : 'Deactivated'} payment link ${link.token} (Status preserved: ${link.status})`,
  });

  res.json({ success: true, isEnabled: link.isEnabled, status: link.status });
});

// POST /api/payment-links/:id/reactivate (Extend validity & optionally reset status even from SUCCESS/FAILED/EXPIRED)
paymentLinkRouter.post('/:id/reactivate', requireAuth('operator'), (req: AuthenticatedRequest, res: Response): void => {
  const isPrivileged = ['super_admin', 'admin', 'manager'].includes(req.adminUser!.role);
  const links = Database.getPaymentLinks();
  const link = links.find((l) => l.id === req.params.id || l.token === req.params.id);

  if (!link) {
    res.status(404).json({ success: false, error: 'Payment link not found.' });
    return;
  }
  if (!isPrivileged && link.createdByAdminId !== req.adminUser!.id) {
    res.status(403).json({ success: false, error: 'Access denied for this payment link.' });
    return;
  }

  const {
    extendHours,
    expiresInHours,
    resetStatus,
    resetStatusTo,
    reason,
    note,
  } = req.body || {};
  const addHours = Math.max(1, Math.min(8760, Number(expiresInHours ?? extendHours) || 72));
  const nowIso = new Date().toISOString();
  const prevStatus = link.status;

  link.expiresAt = new Date(Date.now() + addHours * 3600 * 1000).toISOString();
  link.isEnabled = true;

  const hasResetTarget = resetStatusTo === 'CREATED' || resetStatusTo === 'PENDING';
  const targetResetStatus: 'CREATED' | 'PENDING' = resetStatusTo === 'PENDING' ? 'PENDING' : 'CREATED';
  const shouldReset = Boolean(resetStatus) || hasResetTarget;

  if (shouldReset) {
    if (link.status === 'PARTIALLY_PAID' && (link.paidAmount || 0) > 0 && (link.remainingAmount ?? link.amount) > 0 && !resetStatus) {
      link.status = 'PARTIALLY_PAID';
    } else {
      link.status = targetResetStatus;
      link.paidAmount = 0;
      link.remainingAmount = link.amount;
      link.installments = [];
    }
    link.paidAt = null;
    link.gatewayPayUrl = null;
    link.gatewayOrderNo = null;
    link.activePayAmount = undefined;
    link.activeFallbackGatewayId = undefined;
    link.manualSubmission = undefined;
  } else if (link.status === 'EXPIRED' || link.status === 'FAILED') {
    link.status = (link.paidAmount || 0) > 0 ? 'PARTIALLY_PAID' : 'CREATED';
    link.gatewayPayUrl = null;
    link.activeFallbackGatewayId = undefined;
  }

  link.updatedAt = nowIso;
  Database.savePaymentLinks(links);

  const customReason = (note ?? reason)?.trim();
  const history = Database.getPaymentStatusHistory();
  history.unshift({
    id: 'psh_' + crypto.randomBytes(6).toString('hex'),
    paymentLinkId: link.id,
    previousStatus: prevStatus,
    newStatus: link.status,
    source: 'ADMIN_OVERRIDE',
    reason: customReason || `Link reactivated & validity extended +${addHours}h by ${req.adminUser!.username}`,
    actor: req.adminUser!.username,
    createdAt: nowIso,
  });
  Database.savePaymentStatusHistory(history);

  Database.appendAuditLog({
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
    action: 'PAYMENT_LINK_REACTIVATED',
    entityType: 'PAYMENT_LINK',
    entityId: link.id,
    details: `Reactivated link ${link.token} (+${addHours}h expiry, ${prevStatus} -> ${link.status})`,
  });

  res.json({ success: true, link });
});

// POST /api/payment-links/:id/recheck
paymentLinkRouter.post('/:id/recheck', requireAuth('operator'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const result = await PaymentOrchestrator.queryAndUpdateStatus(req.params.id, req.adminUser!.username);
  res.json(result);
});

// POST /api/payment-links/:id/manual-verify
paymentLinkRouter.post('/:id/manual-verify', requireAuth(['operator', 'admin']), (req: AuthenticatedRequest, res: Response): void => {
  const { id } = req.params;
  const { action, note, utrNumber, approvedAmount } = req.body || {};

  if (action !== 'approve' && action !== 'reject') {
    res.status(400).json({ success: false, error: 'Action must be "approve" or "reject".' });
    return;
  }

  const isPrivileged = ['super_admin', 'admin', 'manager'].includes(req.adminUser!.role);
  const existing = Database.getPaymentLinks().find((l) => l.id === id || l.token === id);
  if (!existing) {
    res.status(404).json({ success: false, error: 'Payment link not found.' });
    return;
  }
  if (!isPrivileged && existing.createdByAdminId !== req.adminUser!.id) {
    res.status(403).json({ success: false, error: 'Access denied for this payment link.' });
    return;
  }

  const result = PaymentOrchestrator.verifyManualPayment(existing.id, {
    action,
    note,
    utrNumber,
    approvedAmount: approvedAmount !== undefined ? Number(approvedAmount) : undefined,
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
  });

  if (!result.success || !result.link) {
    res.status(400).json({ success: false, error: result.error || 'Verification failed.' });
    return;
  }

  res.json({ success: true, link: result.link });
});

// POST /api/payment-links/:id/installments - Admin records a Partial/EMI installment entry
paymentLinkRouter.post('/:id/installments', requireAuth(['operator', 'link_creator']), (req: AuthenticatedRequest, res: Response): void => {
  const { id } = req.params;
  const { amount, utrOrRef, note, method, paidAt } = req.body || {};
  const isPrivileged = ['super_admin', 'admin', 'manager'].includes(req.adminUser!.role);
  const existing = Database.getPaymentLinks().find((l) => l.id === id || l.token === id);

  if (!existing) {
    res.status(404).json({ success: false, error: 'Payment link not found.' });
    return;
  }
  if (!isPrivileged && existing.createdByAdminId !== req.adminUser!.id) {
    res.status(403).json({ success: false, error: 'Access denied for this payment link.' });
    return;
  }

  const result = PaymentOrchestrator.recordManualInstallment(existing.id, {
    amount: parseFloat(amount),
    utrOrRef,
    note,
    method,
    paidAt,
    adminId: req.adminUser!.id,
    adminUsername: req.adminUser!.username,
  });

  if (!result.success || !result.link) {
    const statusCode = result.error?.includes('disabled in Admin') ? 403 : 400;
    res.status(statusCode).json({ success: false, error: result.error || 'Failed to record installment.' });
    return;
  }

  res.status(201).json({ success: true, link: result.link, installment: result.installment });
});

// DELETE /api/payment-links/:id/installments/:instId - Remove erroneous installment entry
paymentLinkRouter.delete('/:id/installments/:instId', requireAuth(['operator', 'admin']), (req: AuthenticatedRequest, res: Response): void => {
  const { id, instId } = req.params;
  const isPrivileged = ['super_admin', 'admin', 'manager'].includes(req.adminUser!.role);
  const existing = Database.getPaymentLinks().find((l) => l.id === id || l.token === id);

  if (!existing) {
    res.status(404).json({ success: false, error: 'Payment link not found.' });
    return;
  }
  if (!isPrivileged && existing.createdByAdminId !== req.adminUser!.id) {
    res.status(403).json({ success: false, error: 'Access denied for this payment link.' });
    return;
  }

  const result = PaymentOrchestrator.deleteInstallment(existing.id, instId, req.adminUser!.id, req.adminUser!.username);
  if (!result.success || !result.link) {
    res.status(400).json({ success: false, error: result.error || 'Failed to delete installment.' });
    return;
  }

  res.json({ success: true, link: result.link });
});

// GET /api/payment-links/:id/tracking
paymentLinkRouter.get('/:id/tracking', requireAuth('read_only'), (req: AuthenticatedRequest, res: Response): void => {
  const { id } = req.params;
  const isPrivileged = ['super_admin', 'admin', 'manager'].includes(req.adminUser!.role);
  const links = Database.getPaymentLinks();
  const link = links.find((l) => l.id === id || l.token === id);

  if (!link) {
    res.status(404).json({ success: false, error: 'Payment link not found.' });
    return;
  }

  if (!isPrivileged && link.createdByAdminId !== req.adminUser!.id) {
    res.status(403).json({ success: false, error: 'Access denied. You can only view tracking for links created by you.' });
    return;
  }

  const account = Database.getGatewayAccounts().find((a) => a.id === link.gatewayAccountId);

  res.json({
    success: true,
    tracking: {
      linkId: link.id,
      token: link.token,
      merchantOrderNo: link.merchantOrderNo,
      status: link.status,
      amountFormatted: link.amountFormatted,
      viewCount: link.viewCount || 0,
      lastViewedAt: link.lastViewedAt || null,
      clickCount: link.clickCount || 0,
      lastClickedAt: link.lastClickedAt || null,
      gatewayOrderNo: link.gatewayOrderNo || link.currentGatewayMchOrderNo || null,
      gatewayAdapter: account?.adapter || 'eaglepay',
      upiHistory: link.upiHistory || [],
      visitorEvents: link.visitorEvents || [],
      orderAttempts: link.orderAttempts || [],
    },
  });
});
