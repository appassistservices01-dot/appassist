const TOKEN_KEY = 'eaglepay_admin_token';
const USER_KEY = 'eaglepay_admin_user';

export function getAuthToken(): string | null {
  const local = localStorage.getItem(TOKEN_KEY);
  if (local) return local;

  // Check cookie fallback
  const match = document.cookie.match(/(?:^|;\s*)eaglepay_admin_token=([^;]+)/);
  if (match) {
    const cookieToken = decodeURIComponent(match[1]);
    localStorage.setItem(TOKEN_KEY, cookieToken);
    return cookieToken;
  }
  return null;
}

export function setAuthToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
  try {
    document.cookie = `eaglepay_admin_token=${encodeURIComponent(token)}; path=/; max-age=2592000; SameSite=Lax`;
    document.cookie = `eaglepay_token=${encodeURIComponent(token)}; path=/; max-age=2592000; SameSite=Lax`;
  } catch {}
}

export function clearAuthToken(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  try {
    document.cookie = 'eaglepay_admin_token=; path=/; max-age=0; SameSite=Lax';
    document.cookie = 'eaglepay_token=; path=/; max-age=0; SameSite=Lax';
  } catch {}
}

export function getCachedUser(): any | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setCachedUser(user: any): void {
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {}
}

export async function apiRequest<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});

  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(endpoint, {
    ...options,
    headers,
  });

  if (response.status === 401 && !endpoint.includes('/auth/login')) {
    clearAuthToken();
    window.dispatchEvent(new CustomEvent('auth:expired'));
  }

  const data = await response.json().catch(() => ({ success: false, error: 'Non-JSON response' }));

  if (!response.ok || data.success === false) {
    throw new Error(data.error || `HTTP error ${response.status}`);
  }

  return data;
}

export const api = {
  // Auth
  login: (username: string, password: string) =>
    apiRequest('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
  login2fa: (tempToken: string, code: string) =>
    apiRequest('/api/auth/2fa/verify', { method: 'POST', body: JSON.stringify({ tempToken, code }) }),
  bind2fa: (tempToken: string, secret: string, code: string) =>
    apiRequest('/api/auth/2fa/bind', { method: 'POST', body: JSON.stringify({ tempToken, secret, code }) }),
  getMe: () => apiRequest('/api/auth/me'),
  logout: () => apiRequest('/api/auth/logout', { method: 'POST' }),

  // Dashboard
  getDashboardStats: (teamMemberId?: string) =>
    apiRequest(`/api/dashboard/stats${teamMemberId && teamMemberId !== 'ALL' ? `?teamMemberId=${encodeURIComponent(teamMemberId)}` : ''}`),

  // Customers
  getCustomers: (params?: string | { search?: string; createdByAdminId?: string }) => {
    if (typeof params === 'string') {
      return apiRequest(`/api/customers${params ? `?search=${encodeURIComponent(params)}` : ''}`);
    }
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.createdByAdminId && params.createdByAdminId !== 'ALL') q.set('createdByAdminId', params.createdByAdminId);
    return apiRequest(`/api/customers?${q.toString()}`);
  },
  getCustomer: (id: string) => apiRequest(`/api/customers/${id}`),
  createCustomer: (data: any) => apiRequest('/api/customers', { method: 'POST', body: JSON.stringify(data) }),
  updateCustomer: (id: string, data: any) =>
    apiRequest(`/api/customers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteCustomer: (id: string) =>
    apiRequest(`/api/customers/${id}`, { method: 'DELETE' }),
  bulkDeleteCustomers: (ids: string[]) =>
    apiRequest('/api/customers/bulk-delete', { method: 'POST', body: JSON.stringify({ ids }) }),

  // Payment Links
  getPaymentLinks: (params: {
    status?: string;
    brandId?: string;
    search?: string;
    createdByAdminId?: string;
    datePreset?: string;
    startDate?: string;
    endDate?: string;
    linkType?: string;
  } = {}) => {
    const q = new URLSearchParams();
    if (params.status && params.status !== 'ALL') q.set('status', params.status);
    if (params.brandId && params.brandId !== 'ALL') q.set('brandId', params.brandId);
    if (params.search) q.set('search', params.search);
    if (params.createdByAdminId && params.createdByAdminId !== 'ALL') q.set('createdByAdminId', params.createdByAdminId);
    if (params.datePreset && params.datePreset !== 'all') q.set('datePreset', params.datePreset);
    if (params.startDate) q.set('startDate', params.startDate);
    if (params.endDate) q.set('endDate', params.endDate);
    if (params.linkType && params.linkType !== 'ALL') q.set('linkType', params.linkType);
    return apiRequest(`/api/payment-links?${q.toString()}`);
  },
  getPaymentLink: (id: string) => apiRequest(`/api/payment-links/${id}`),
  createPaymentLink: (data: any) =>
    apiRequest('/api/payment-links', { method: 'POST', body: JSON.stringify(data) }),
  bulkCreatePaymentLinks: (data: {
    rows: any[];
    defaultBrandId?: string;
    defaultGatewayAccountId?: string;
    defaultExpiresInHours?: number;
  }) => apiRequest('/api/payment-links/bulk-create', { method: 'POST', body: JSON.stringify(data) }),
  updatePaymentLink: (id: string, data: any) =>
    apiRequest(`/api/payment-links/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deletePaymentLink: (id: string) =>
    apiRequest(`/api/payment-links/${id}`, { method: 'DELETE' }),
  bulkDeletePaymentLinks: (ids: string[]) =>
    apiRequest('/api/payment-links/bulk-delete', { method: 'POST', body: JSON.stringify({ ids }) }),
  togglePaymentLink: (id: string) =>
    apiRequest(`/api/payment-links/${id}/toggle`, { method: 'PATCH' }),
  reactivatePaymentLink: (id: string, data: { expiresInHours?: number; resetStatusTo?: 'CREATED' | 'PENDING'; note?: string } = {}) =>
    apiRequest(`/api/payment-links/${id}/reactivate`, { method: 'POST', body: JSON.stringify(data) }),
  recheckPaymentLink: (id: string) =>
    apiRequest(`/api/payment-links/${id}/recheck`, { method: 'POST' }),
  getPaymentLinkTracking: (id: string) =>
    apiRequest(`/api/payment-links/${id}/tracking`),
  verifyManualPayment: (
    id: string,
    data: { action: 'approve' | 'reject'; note?: string; utrNumber?: string; approvedAmount?: number }
  ) =>
    apiRequest(`/api/payment-links/${id}/manual-verify`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  recordInstallment: (
    id: string,
    data: { amount: number; utrOrRef?: string; note?: string; method?: 'manual_upi' | 'gateway' | 'admin_manual'; paidAt?: string }
  ) =>
    apiRequest(`/api/payment-links/${id}/installments`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  deleteInstallment: (id: string, instId: string) =>
    apiRequest(`/api/payment-links/${id}/installments/${instId}`, {
      method: 'DELETE',
    }),

  // Brands & Templates
  getBrands: () => apiRequest('/api/brands'),
  createBrand: (data: any) => apiRequest('/api/brands', { method: 'POST', body: JSON.stringify(data) }),
  updateBrand: (id: string, data: any) => apiRequest(`/api/brands/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  getBrandTemplate: (brandId: string) => apiRequest(`/api/brands/${brandId}/template`),
  updateBrandTemplate: (brandId: string, htmlContent: string, changeNotes?: string) =>
    apiRequest(`/api/brands/${brandId}/template`, {
      method: 'PUT',
      body: JSON.stringify({ htmlContent, changeNotes }),
    }),
  getTemplateVariables: () => apiRequest('/api/brands/templates/variables'),
  previewTemplate: (htmlContent: string, brandId?: string) =>
    apiRequest('/api/brands/templates/preview', {
      method: 'POST',
      body: JSON.stringify({ htmlContent, brandId }),
    }),

  // Gateway Accounts
  getGatewayAccounts: () => apiRequest('/api/gateway-accounts'),
  createGatewayAccount: (data: any) =>
    apiRequest('/api/gateway-accounts', { method: 'POST', body: JSON.stringify(data) }),
  updateGatewayAccount: (id: string, data: any) =>
    apiRequest(`/api/gateway-accounts/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  testGatewayAccount: (id: string) =>
    apiRequest(`/api/gateway-accounts/${id}/test`, { method: 'POST' }),
  rotateGatewayUpi: (id: string) =>
    apiRequest(`/api/gateway-accounts/${id}/rotate-upi`, { method: 'POST' }),

  // Webhooks
  getWebhookLogs: () => apiRequest('/api/webhooks/logs'),
  simulateWebhook: (data: any) =>
    apiRequest('/api/webhooks/simulate', { method: 'POST', body: JSON.stringify(data) }),

  // Reports
  getReportSummary: () => apiRequest('/api/reports/summary'),
  getTeamMemberDossier: (memberId: string) => apiRequest(`/api/reports/team-member/${memberId}/dossier`),
  downloadReportsCsv: async (type: 'payments' | 'settlements' = 'payments') => {
    const token = getAuthToken();
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const response = await fetch(`/api/reports/export/csv?type=${encodeURIComponent(type)}`, { headers });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || `Export failed (HTTP ${response.status})`);
    }
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = type === 'settlements' ? 'settlement_utr_ledger.csv' : 'payments_report.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },

  // Audit Logs
  getAuditLogs: (params?: string | {
    search?: string;
    action?: string;
    entityType?: string;
    adminId?: string;
    datePreset?: string;
  }) => {
    if (typeof params === 'string') {
      return apiRequest(`/api/audit-logs${params ? `?search=${encodeURIComponent(params)}` : ''}`);
    }
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.action && params.action !== 'ALL') q.set('action', params.action);
    if (params?.entityType && params.entityType !== 'ALL') q.set('entityType', params.entityType);
    if (params?.adminId && params.adminId !== 'ALL') q.set('adminId', params.adminId);
    if (params?.datePreset && params.datePreset !== 'all') q.set('datePreset', params.datePreset);
    return apiRequest(`/api/audit-logs?${q.toString()}`);
  },

  // Tests
  runTests: () => apiRequest('/api/tests/run', { method: 'POST' }),

  // System & Settings
  getHealth: () => apiRequest('/api/system/health'),
  getSettings: () => apiRequest('/api/system/settings'),
  updateSettings: (data: any) => apiRequest('/api/system/settings', { method: 'PUT', body: JSON.stringify(data) }),
  getFeatureFlags: () => apiRequest('/api/system/features'),
  updateFeatureFlags: (flags: Record<string, boolean>) =>
    apiRequest('/api/system/features', { method: 'PATCH', body: JSON.stringify(flags) }),
  getAlertLogs: () => apiRequest('/api/system/alerts/logs'),
  clearAlertLogs: () => apiRequest('/api/system/alerts/logs', { method: 'DELETE' }),
  sendTestAlert: (data: { event?: string; linkId?: string } = {}) =>
    apiRequest('/api/system/alerts/test', { method: 'POST', body: JSON.stringify(data) }),
  logManualAlert: (data: {
    event?: string;
    mode?: 'manual_whatsapp' | 'manual_sms' | 'manual_copy';
    linkId?: string;
    message: string;
  }) => apiRequest('/api/system/alerts/manual-log', { method: 'POST', body: JSON.stringify(data) }),
  getBankSyncLogs: () => apiRequest('/api/system/bank-utr-sync/logs'),
  runBankUtrSync: (data: { rawText: string; autoApprove?: boolean }) =>
    apiRequest('/api/system/bank-utr-sync', { method: 'POST', body: JSON.stringify(data) }),
  getMaintenanceStats: () => apiRequest('/api/system/maintenance/stats'),
  pruneExpiredData: () => apiRequest('/api/system/maintenance/prune', { method: 'POST' }),
  rotateSuperKey: (newKey?: string) =>
    apiRequest('/api/system/security/rotate-super-key', { method: 'POST', body: JSON.stringify({ newKey }) }),

  // Auth, Profile & Password
  changePassword: (data: { currentPassword?: string; newPassword: string }) =>
    apiRequest('/api/auth/change-password', { method: 'POST', body: JSON.stringify(data) }),
  updateProfile: (data: { username?: string; email?: string; name?: string }) =>
    apiRequest('/api/auth/profile', { method: 'PUT', body: JSON.stringify(data) }),

  // Team Management
  getTeamMembers: () => apiRequest('/api/auth/team'),
  createTeamMember: (data: any) =>
    apiRequest('/api/auth/team', { method: 'POST', body: JSON.stringify(data) }),
  updateTeamMember: (id: string, data: any) =>
    apiRequest(`/api/auth/team/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteTeamMember: (id: string) =>
    apiRequest(`/api/auth/team/${id}`, { method: 'DELETE' }),
  resetTeam2fa: (id: string) =>
    apiRequest(`/api/auth/team/${id}/reset-2fa`, { method: 'POST' }),

  // Notice Templates
  getNoticeTemplates: () => apiRequest('/api/notice-templates'),
  createNoticeTemplate: (data: any) =>
    apiRequest('/api/notice-templates', { method: 'POST', body: JSON.stringify(data) }),
  updateNoticeTemplate: (id: string, data: any) =>
    apiRequest(`/api/notice-templates/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteNoticeTemplate: (id: string) =>
    apiRequest(`/api/notice-templates/${id}`, { method: 'DELETE' }),
  renderNoticeTemplate: (data: { templateId?: string; customContent?: string; paymentLinkId: string }) =>
    apiRequest('/api/notice-templates/render', { method: 'POST', body: JSON.stringify(data) }),

  // Public Checkout & Public Home
  getPublicHome: () => apiRequest('/api/public/home'),
  getPublicCheckout: (token: string) => apiRequest(`/api/public/checkout/${token}`),
  initiatePublicPay: (token: string, payAmount?: number) =>
    apiRequest(`/api/public/checkout/${token}/pay`, {
      method: 'POST',
      body: JSON.stringify(payAmount !== undefined ? { payAmount } : {}),
    }),
  checkPublicStatus: (token: string) =>
    apiRequest(`/api/public/checkout/${token}/check-status`, { method: 'POST' }),
  submitManualPaymentProof: (
    token: string,
    data: {
      utrNumber?: string;
      screenshotDataUrl?: string;
      screenshots?: Array<{
        slotIndex: number;
        expectedAmount?: number;
        label?: string;
        dataUrl: string;
        fileName?: string;
        utrNumber?: string;
      }>;
      paymentMethodChoice?: 'upi_single' | 'qr_gallery_split';
      payerNote?: string;
      paidAmount?: number;
      paidToUpiId?: string;
      paidToPoolItemId?: string;
    }
  ) =>
    apiRequest(`/api/public/checkout/${token}/manual-submit`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  sendCheckoutTelemetry: (token: string, payload: Record<string, any>) =>
    apiRequest(`/api/public/checkout/${token}/telemetry`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Bulk Export & Import for Payment Links Migration (v2 Multi-Brand Environment Support)
  downloadPaymentLinksExport: async (
    format: 'json' | 'csv',
    params: {
      status?: string;
      brandId?: string;
      search?: string;
      createdByAdminId?: string;
      datePreset?: string;
      startDate?: string;
      endDate?: string;
      ids?: string;
      linkType?: string;
      includeEnvironment?: boolean;
    } = {}
  ) => {
    const q = new URLSearchParams();
    if (params.status && params.status !== 'ALL') q.set('status', params.status);
    if (params.brandId && params.brandId !== 'ALL') q.set('brandId', params.brandId);
    if (params.search) q.set('search', params.search);
    if (params.createdByAdminId && params.createdByAdminId !== 'ALL') q.set('createdByAdminId', params.createdByAdminId);
    if (params.datePreset && params.datePreset !== 'all') q.set('datePreset', params.datePreset);
    if (params.startDate) q.set('startDate', params.startDate);
    if (params.endDate) q.set('endDate', params.endDate);
    if (params.ids) q.set('ids', params.ids);
    if (params.linkType && params.linkType !== 'ALL') q.set('linkType', params.linkType);
    if (params.includeEnvironment === false) q.set('includeEnvironment', 'false');

    const token = getAuthToken();
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);

    const endpoint = `/api/payment-links/export/${format}?${q.toString()}`;
    const response = await fetch(endpoint, { headers });
    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || `Export failed (HTTP ${response.status})`);
    }
    const blob = await response.blob();
    const disposition = response.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const fallbackName =
      format === 'json'
        ? `appassist-full-backup-${new Date().toISOString().slice(0, 10)}.json`
        : `payment_links_export_${new Date().toISOString().slice(0, 10)}.csv`;
    const filename = match ? match[1] : fallbackName;

    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    return { success: true, filename };
  },
  importPaymentLinks: (payload: {
    links: any[];
    brands?: any[];
    brandTemplates?: any[];
    templateVersions?: any[];
    gatewayAccounts?: any[];
    noticeTemplates?: any[];
    homePageConfig?: any;
    siteDefaults?: any;
    duplicateStrategy?: 'skip' | 'overwrite';
    brandMode?: 'auto_restore' | 'match' | 'override';
    syncExistingBrands?: boolean;
    targetBrandId?: string;
    gatewayMode?: 'auto_restore' | 'match' | 'override';
    syncExistingGateways?: boolean;
    targetGatewayAccountId?: string;
    restoreNoticeTemplates?: boolean;
    restoreHomeConfig?: boolean;
    extendExpiryHours?: number;
  }) =>
    apiRequest('/api/payment-links/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // System Self-Update (Standard ZIP Package Engine)
  getSystemUpdateStatus: () => apiRequest('/api/system/update/status'),
  downloadCodeUpdateStarterZip: async (
    options: { mode?: 'starter' | 'full'; includeDist?: boolean; includeData?: boolean } = {}
  ) => {
    const q = new URLSearchParams();
    q.set('mode', options.mode === 'full' ? 'full' : 'starter');
    if (options.includeDist) q.set('includeDist', 'true');
    if (options.includeData) q.set('includeData', 'true');

    const token = getAuthToken();
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const response = await fetch(`/api/system/update/export-code?${q.toString()}`, { headers });
    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || `Failed to export codebase ZIP (HTTP ${response.status})`);
    }
    const fileCount = Number(response.headers.get('X-Export-File-Count') || '0');
    const blob = await response.blob();
    const disposition = response.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename =
      match?.[1] ||
      `appassist-${options.mode === 'full' ? 'complete-source' : 'update'}-${new Date().toISOString().slice(0, 10)}.zip`;
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    return { success: true, filename, fileCount };
  },
  downloadManifestTemplate: async () => {
    const token = getAuthToken();
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const response = await fetch('/api/system/update/manifest-template', { headers });
    if (!response.ok) throw new Error(`HTTP error ${response.status}`);
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'update-manifest.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },
  createSystemSnapshot: (label?: string) =>
    apiRequest('/api/system/update/snapshot', {
      method: 'POST',
      body: JSON.stringify({ label }),
    }),
  rebuildSystemFrontend: () =>
    apiRequest('/api/system/update/rebuild', {
      method: 'POST',
    }),
  inspectSystemUpdateZip: async (file: File) => {
    const token = getAuthToken();
    const headers = new Headers({ 'Content-Type': 'application/zip' });
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const response = await fetch('/api/system/update/inspect', {
      method: 'POST',
      headers,
      body: file,
    });
    const data = await response.json().catch(() => ({ success: false, error: 'Invalid server response' }));
    if (!response.ok || data.success === false) {
      throw new Error(data.error || `Inspection failed (HTTP ${response.status})`);
    }
    return data;
  },
  applySystemUpdateZip: async (
    file: File,
    options: { createBackup?: boolean; runBuild?: 'auto' | 'true' | 'false' } = {}
  ) => {
    const q = new URLSearchParams();
    q.set('createBackup', options.createBackup !== false ? 'true' : 'false');
    q.set('runBuild', options.runBuild || 'auto');
    const token = getAuthToken();
    const headers = new Headers({ 'Content-Type': 'application/zip' });
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const response = await fetch(`/api/system/update/apply?${q.toString()}`, {
      method: 'POST',
      headers,
      body: file,
    });
    const data = await response.json().catch(() => ({ success: false, error: 'Invalid server response' }));
    if (!response.ok || data.success === false) {
      throw new Error(data.error || `Update failed (HTTP ${response.status})`);
    }
    return data;
  },
  inspectBackupSnapshot: (filename: string) =>
    apiRequest(`/api/system/update/backups/${encodeURIComponent(filename)}/inspect`),
  downloadBackupSnapshot: async (filename: string) => {
    const token = getAuthToken();
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const response = await fetch(`/api/system/update/backups/${encodeURIComponent(filename)}/download`, { headers });
    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || `Download failed (HTTP ${response.status})`);
    }
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },
  deleteBackupSnapshot: (filename: string) =>
    apiRequest(`/api/system/update/backups/${encodeURIComponent(filename)}`, {
      method: 'DELETE',
    }),
  pruneBackupSnapshots: (keepLatest = 0) =>
    apiRequest('/api/system/update/backups/prune', {
      method: 'POST',
      body: JSON.stringify({ keepLatest }),
    }),
  deleteUpdateHistoryEntry: (id: string) =>
    apiRequest(`/api/system/update/history/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  clearUpdateHistory: () =>
    apiRequest('/api/system/update/history', {
      method: 'DELETE',
    }),
  rollbackSystemUpdate: (
    backupFile: string,
    options: { cleanAddedFiles?: boolean; runBuild?: boolean } = {}
  ) =>
    apiRequest('/api/system/update/rollback', {
      method: 'POST',
      body: JSON.stringify({ backupFile, ...options }),
    }),
  restartSystemServer: () =>
    apiRequest('/api/system/update/restart', {
      method: 'POST',
    }),

  // WhatsApp Web Multi-Account Business CRM (Baileys QR & Phone Code Pairing)
  getWaAccounts: () => apiRequest('/api/whatsapp/accounts'),
  createWaAccount: (data: {
    label: string;
    dailyLimit?: number;
    cooldownSeconds?: number;
    burstLimitCount?: number;
    burstCooldownMinutes?: number;
    isDefault?: boolean;
  }) => apiRequest('/api/whatsapp/accounts', { method: 'POST', body: JSON.stringify(data) }),
  updateWaAccount: (id: string, data: any) =>
    apiRequest(`/api/whatsapp/accounts/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  pairWaAccount: (id: string, pairingPhone?: string) =>
    apiRequest(`/api/whatsapp/accounts/${id}/pair`, {
      method: 'POST',
      body: JSON.stringify(pairingPhone ? { pairingPhone } : {}),
    }),
  disconnectWaAccount: (id: string, clearAuth = false) =>
    apiRequest(`/api/whatsapp/accounts/${id}/disconnect`, {
      method: 'POST',
      body: JSON.stringify({ clearAuth }),
    }),
  deleteWaAccount: (id: string) =>
    apiRequest(`/api/whatsapp/accounts/${id}`, { method: 'DELETE' }),
  getWaInbox: (params?: { accountId?: string; phone?: string }) => {
    const q = new URLSearchParams();
    if (params?.accountId && params.accountId !== 'ALL') q.set('accountId', params.accountId);
    if (params?.phone) q.set('phone', params.phone);
    return apiRequest(`/api/whatsapp/inbox?${q.toString()}`);
  },
  updateWaThreadMeta: (
    threadKey: string,
    patch: {
      status?: 'open' | 'resolved' | 'pending_payment';
      labels?: string[];
      starred?: boolean;
      assignedAdminId?: string;
      ptpDate?: string;
      ptpAmount?: number | string;
      ptpNote?: string;
      markRead?: boolean;
    }
  ) =>
    apiRequest(`/api/whatsapp/threads/${encodeURIComponent(threadKey)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  sendWaMessage: (data: {
    accountId?: string;
    phone: string;
    body: string;
    customerId?: string;
    customerName?: string;
    linkToken?: string;
    templateUsed?: string;
    isInternalNote?: boolean;
    mediaDataUrl?: string;
    mediaType?: 'image' | 'document';
    fileName?: string;
  }) => apiRequest('/api/whatsapp/send', { method: 'POST', body: JSON.stringify(data) }),
  getWaQuickReplies: () => apiRequest('/api/whatsapp/quick-replies'),
  createWaQuickReply: (data: { shortcut: string; title: string; category?: string; body: string }) =>
    apiRequest('/api/whatsapp/quick-replies', { method: 'POST', body: JSON.stringify(data) }),
  updateWaQuickReply: (id: string, data: any) =>
    apiRequest(`/api/whatsapp/quick-replies/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteWaQuickReply: (id: string) =>
    apiRequest(`/api/whatsapp/quick-replies/${id}`, { method: 'DELETE' }),
  getWaAutoRules: () => apiRequest('/api/whatsapp/auto-rules'),
  setWaAutoMaster: (enabled: boolean) =>
    apiRequest('/api/whatsapp/auto-rules/master', { method: 'PUT', body: JSON.stringify({ enabled }) }),
  createWaAutoRule: (data: any) =>
    apiRequest('/api/whatsapp/auto-rules', { method: 'POST', body: JSON.stringify(data) }),
  updateWaAutoRule: (id: string, data: any) =>
    apiRequest(`/api/whatsapp/auto-rules/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteWaAutoRule: (id: string) =>
    apiRequest(`/api/whatsapp/auto-rules/${id}`, { method: 'DELETE' }),
  getWaCampaigns: () => apiRequest('/api/whatsapp/campaigns'),
  startWaCampaign: (data: {
    name: string;
    accountId?: string;
    autoRotatePool?: boolean;
    delaySeconds?: number;
    targets: Array<{
      phone: string;
      customerId?: string;
      customerName?: string;
      linkToken?: string;
      body: string;
    }>;
  }) => apiRequest('/api/whatsapp/campaigns/start', { method: 'POST', body: JSON.stringify(data) }),
  stopWaCampaign: (id: string) =>
    apiRequest(`/api/whatsapp/campaigns/${id}/stop`, { method: 'POST' }),

  // Telegram Admin Bot
  testTelegramBot: (data: { botToken?: string; chatIds?: string[]; sendSampleMessage?: boolean } = {}) =>
    apiRequest('/api/system/telegram/test', { method: 'POST', body: JSON.stringify(data) }),
  fetchTelegramChats: (botToken?: string) =>
    apiRequest('/api/system/telegram/fetch-chats', { method: 'POST', body: JSON.stringify({ botToken }) }),
  setTelegramWebhook: (publicBaseUrl?: string) =>
    apiRequest('/api/system/telegram/set-webhook', {
      method: 'POST',
      body: JSON.stringify(publicBaseUrl ? { publicBaseUrl } : {}),
    }),

  // Automated Scheduled Encrypted JSON Backups & Restore
  getBackups: () => apiRequest('/api/system/backups'),
  createBackup: (data: { passphrase?: string; encrypt?: boolean } = {}) =>
    apiRequest('/api/system/backups/create', { method: 'POST', body: JSON.stringify(data) }),
  downloadBackup: async (filename: string) => {
    const token = getAuthToken();
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const response = await fetch(`/api/system/backups/${encodeURIComponent(filename)}/download`, { headers });
    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || `Backup download failed (HTTP ${response.status})`);
    }
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },
  restoreBackup: (filename: string, passphrase?: string) =>
    apiRequest(`/api/system/backups/${encodeURIComponent(filename)}/restore`, {
      method: 'POST',
      body: JSON.stringify(passphrase ? { passphrase } : {}),
    }),
  deleteBackup: (filename: string) =>
    apiRequest(`/api/system/backups/${encodeURIComponent(filename)}`, { method: 'DELETE' }),

  // External CRM API Connectors (LoanPulse Collection CRM & Custom CRMs)
  getCrmIntegrations: () => apiRequest('/api/crm-integrations'),
  createCrmConnector: (data: {
    name: string;
    crmType?: 'loanpulse' | 'custom';
    scopes?: string[];
    defaultBrandId?: string;
    defaultGatewayAccountId?: string;
    webhookUrl?: string;
    webhookEvents?: string[];
    allowedOrigins?: string[] | string;
    isActive?: boolean;
  }) => apiRequest('/api/crm-integrations', { method: 'POST', body: JSON.stringify(data) }),
  updateCrmConnector: (id: string, data: any) =>
    apiRequest(`/api/crm-integrations/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  rotateCrmApiKey: (id: string) =>
    apiRequest(`/api/crm-integrations/${id}/rotate-key`, { method: 'POST' }),
  rotateCrmWebhookSecret: (id: string) =>
    apiRequest(`/api/crm-integrations/${id}/rotate-webhook-secret`, { method: 'POST' }),
  testCrmWebhook: (id: string) =>
    apiRequest(`/api/crm-integrations/${id}/test-webhook`, { method: 'POST' }),
  deleteCrmConnector: (id: string) =>
    apiRequest(`/api/crm-integrations/${id}`, { method: 'DELETE' }),

  // Manual Gateway Pro Control Hub
  getManualGatewayOverview: () => apiRequest('/api/manual-gateway/overview'),
  getManualVerificationQueue: (params?: { status?: string; search?: string; gatewayId?: string }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.search) q.set('search', params.search);
    if (params?.gatewayId && params.gatewayId !== 'ALL') q.set('gatewayId', params.gatewayId);
    return apiRequest(`/api/manual-gateway/queue?${q.toString()}`);
  },
  verifyManualQueueItem: (
    linkId: string,
    data: { action: 'approve' | 'reject'; note?: string; utrNumber?: string; approvedAmount?: number }
  ) =>
    apiRequest(`/api/manual-gateway/queue/${linkId}/verify`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  bulkVerifyManualQueue: (data: { linkIds: string[]; action: 'approve' | 'reject'; note?: string }) =>
    apiRequest('/api/manual-gateway/queue/bulk-verify', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  toggleManualPoolItem: (gatewayId: string, poolItemId: string) =>
    apiRequest(`/api/manual-gateway/${gatewayId}/pool/${poolItemId}/toggle`, { method: 'POST' }),
  resetManualPoolUsage: (gatewayId: string, poolItemId?: string) =>
    apiRequest(`/api/manual-gateway/${gatewayId}/pool/reset-usage`, {
      method: 'POST',
      body: JSON.stringify(poolItemId ? { poolItemId } : {}),
    }),
  simulateManualRoute: (gatewayId: string, data: { amount: number; brandId?: string }) =>
    apiRequest(`/api/manual-gateway/${gatewayId}/simulate-route`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};
