import { SignatureService } from './SignatureService.js';
import { TemplateEngine } from './TemplateEngine.js';
import { ExportService } from './ExportService.js';
import { PaymentOrchestrator } from './PaymentOrchestrator.js';
import { AuthService } from './AuthService.js';
import { Database, DEFAULT_MANUAL_GATEWAY_CONFIG } from '../db/database.js';
import { EaglePayAdapter } from '../adapters/EaglePayAdapter.js';
import { BankAlertParser } from './BankAlertParser.js';
import { GatewayAccount, PaymentLink } from '../types.js';

export interface TestResultItem {
  id: string;
  name: string;
  category: string;
  passed: boolean;
  durationMs: number;
  assertion: string;
  details?: string;
}

export class TestSuiteRunner {
  public static async runAllTests(): Promise<{
    total: number;
    passed: number;
    failed: number;
    results: TestResultItem[];
  }> {
    const results: TestResultItem[] = [];

    const run = async (
      name: string,
      category: string,
      assertion: string,
      fn: () => Promise<void> | void
    ) => {
      const start = Date.now();
      try {
        await fn();
        results.push({
          id: 'test_' + results.length,
          name,
          category,
          passed: true,
          durationMs: Date.now() - start,
          assertion,
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        results.push({
          id: 'test_' + results.length,
          name,
          category,
          passed: false,
          durationMs: Date.now() - start,
          assertion,
          details: msg,
        });
      }
    };

    // 1. Signature Generation
    await run(
      'Eagle Pay Signature Calculation',
      'Cryptography',
      'Should sort ASCII keys, omit empty/null and sign field, append secret and return uppercase MD5',
      () => {
        const params = {
          mchId: 'MCH100',
          mchOrderNo: 'ORD_123',
          amount: '500.00',
          emptyField: '',
          nullField: null,
          sign: 'OLD_SIGN',
        };
        const secret = 'my_secret_key';
        const { signature, rawString } = SignatureService.generateSignature(params, secret);

        if (rawString !== 'amount=500.00&mchId=MCH100&mchOrderNo=ORD_123&key=my_secret_key') {
          throw new Error(`Raw string mismatch: ${rawString}`);
        }
        if (!/^[0-9A-F]{32}$/.test(signature)) {
          throw new Error(`Signature format invalid: ${signature}`);
        }
      }
    );

    // 2. Callback Signature Verification
    await run(
      'Eagle Pay Callback Verification',
      'Cryptography',
      'Should verify matching callback signature and reject forged or mismatched payloads',
      () => {
        const payload = {
          mchId: 'MCH100',
          orderNo: 'EAGLE_99',
          mchOrderNo: 'ORD_123',
          amount: '500.00',
          status: 'success',
        };
        const secret = 'sec_xyz_88';
        const { signature } = SignatureService.generateSignature(payload, secret);

        const validCheck = SignatureService.verifySignature(payload, signature, secret);
        if (!validCheck.isValid) throw new Error('Valid signature failed verification');

        const forgedCheck = SignatureService.verifySignature(payload, 'FORGED_SIGNATURE_HEX', secret);
        if (forgedCheck.isValid) throw new Error('Forged signature unexpectedly accepted');
      }
    );

    // 3. Amount Validation
    await run(
      'Amount Validation & Decimal Precision',
      'Validation',
      'Should reject zero or negative amounts, and enforce positive decimal values',
      () => {
        const adminId = Database.getAdmins()[0]?.id || 'adm_1';
        const invalid1 = PaymentOrchestrator.createPaymentLink({
          customerId: 'cust_01',
          brandId: 'brd_samvit_01',
          gatewayAccountId: 'gw_eagle_sandbox',
          amount: -50,
          description: 'Negative test',
          adminId,
        });
        if (invalid1.success) throw new Error('Negative amount was accepted');

        const invalid2 = PaymentOrchestrator.createPaymentLink({
          customerId: 'cust_01',
          brandId: 'brd_samvit_01',
          gatewayAccountId: 'gw_eagle_sandbox',
          amount: 0,
          description: 'Zero test',
          adminId,
        });
        if (invalid2.success) throw new Error('Zero amount was accepted');
      }
    );

    // 4. Secure Random Public Token
    await run(
      'Cryptographically Random Public Token',
      'Security',
      'Tokens must start with PAY, use unpredictable random characters, and never use sequential database IDs',
      () => {
        const tokens = new Set<string>();
        for (let i = 0; i < 50; i++) {
          const t = PaymentOrchestrator.generateSecureToken();
          if (!t.startsWith('PAY') || t.length < 8) {
            throw new Error(`Token format invalid: ${t}`);
          }
          if (tokens.has(t)) {
            throw new Error(`Duplicate token generated: ${t}`);
          }
          tokens.add(t);
        }
      }
    );

    // 5. Template Engine XSS Escaping
    await run(
      'Template XSS Escaping',
      'Security',
      'Dynamic customer inputs with malicious HTML or scripts must be contextually escaped',
      () => {
        const rawTemplate = '<div>Hello {{customer.name}}</div>';
        const rendered = TemplateEngine.render(rawTemplate, {
          payment: { amount: '100.00', order_number: 'ORD', status: 'CREATED', created_at: '', expires_at: '' },
          customer: { name: '<script>alert(1)</script>', mobile: '123', email: 'test@example.com' },
          brand: { name: 'Brand', logo: '', primary_color: '#000', secondary_color: '#fff' },
        });

        if (rendered.includes('<script>')) {
          throw new Error(`XSS vulnerability: unescaped script tag found: ${rendered}`);
        }
        if (!rendered.includes('&lt;script&gt;alert(1)&lt;/script&gt;')) {
          throw new Error(`Failed to escape correctly: ${rendered}`);
        }
      }
    );

    // 6. Template Validation Rules
    await run(
      'Template Safety Validator',
      'Security',
      'Should reject direct script tags or inline event handlers in template editor',
      () => {
        const invalidScript = '<div onclick="steal()">Click</div><script>fetch()</script>';
        const validation = TemplateEngine.validateTemplate(invalidScript);
        if (validation.isValid) throw new Error('Dangerous script template was validated as valid');
        if (validation.errors.length < 2) throw new Error('Expected at least 2 security errors');
      }
    );

    // 7. CSV Injection Sanitization
    await run(
      'CSV Export Formula Injection Mitigation',
      'Security',
      'Cells starting with =, +, -, @ must be prepended with a single quote to neutralize spreadsheet execution',
      () => {
        const maliciousVal = '=CMD|"/C calc"!A0';
        const sanitized = ExportService.sanitizeCell(maliciousVal);
        if (!sanitized.startsWith(`"'=`)) {
          throw new Error(`Formula injection not neutralized: ${sanitized}`);
        }
      }
    );

    // 8. Auth Password Verification & Salting
    await run(
      'Password Hashing & PBKDF2 Salting',
      'Authentication',
      'Passwords must be hashed with unique salts and verified strictly',
      () => {
        const salt = 'unique_salt_test_123';
        const hash1 = AuthService.hashPassword('SecretPass123!', salt);
        const hash2 = AuthService.hashPassword('SecretPass123!', salt);
        const wrongHash = AuthService.hashPassword('WrongPassword', salt);

        if (hash1 !== hash2) throw new Error('Hash deterministic calculation failed');
        if (hash1 === wrongHash) throw new Error('Different passwords produced identical hash');
      }
    );

    // 9. Login Rate Limiting
    await run(
      'Brute Force Protection Rate Limiting',
      'Security',
      'Account or IP must be temporarily locked after 5 consecutive failed attempts',
      () => {
        const testUser = 'brute_test_user_' + Date.now();
        AuthService.clearFailedAttempts(testUser);

        for (let i = 0; i < 5; i++) {
          AuthService.recordFailedAttempt(testUser);
        }

        const check = AuthService.checkRateLimit(testUser);
        if (!check.isLocked) throw new Error('User was not locked after 5 failed attempts');
        AuthService.clearFailedAttempts(testUser);
      }
    );

    // 10. Role-based Permission Boundary
    await run(
      'RBAC Role Hierarchy',
      'Authorization',
      'Super Admin > Admin > Operator > Read Only permissions must be enforced server-side',
      () => {
        if (!AuthService.hasPermission('super_admin', 'admin')) throw new Error('Super admin should have admin rights');
        if (!AuthService.hasPermission('admin', 'operator')) throw new Error('Admin should have operator rights');
        if (AuthService.hasPermission('read_only', 'admin')) throw new Error('Read only should NOT have admin rights');
        if (AuthService.hasPermission('operator', 'super_admin')) throw new Error('Operator should NOT have super admin rights');
      }
    );

    // 11. Idempotent Webhook Processing
    await run(
      'Callback Idempotency & No Duplicate Success Downgrade',
      'Payments',
      'Repeated webhook callbacks for an already SUCCESS payment must be acknowledged without duplicate transitions or downgrades',
      async () => {
        const links = Database.getPaymentLinks();
        const accounts = Database.getGatewayAccounts();
        const targetAcc = accounts.find((a) => (a.adapter === 'eaglepay' || a.adapter === 'mock') && Boolean(a.mchKey));
        let paidLink: any = null;
        let createdTempLinkId: string | null = null;

        if (targetAcc) {
          const brandId = Database.getBrands()[0]?.id || 'brd_samvit_01';
          const customerId = Database.getCustomers()[0]?.id || 'cust_01';
          const adminId = Database.getAdmins()[0]?.id || 'adm_1';
          const tempOrderNo = `ORD_IDEMP_TEST_${Date.now()}`;
          const tempLink = {
            id: `plink_test_${Date.now()}`,
            token: `PAYTEST${Math.floor(1000 + Math.random() * 9000)}`,
            shortCode: `T${Math.floor(10000 + Math.random() * 89999)}`,
            customerId,
            brandId,
            gatewayAccountId: targetAcc.id,
            merchantOrderNo: tempOrderNo,
            amount: 100,
            amountFormatted: '100.00',
            currency: 'INR' as const,
            description: 'Idempotency automated check',
            status: 'SUCCESS' as const,
            isEnabled: true,
            expiresAt: new Date(Date.now() + 3600000).toISOString(),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            paidAt: new Date().toISOString(),
            createdByAdminId: adminId,
          };
          links.unshift(tempLink);
          Database.savePaymentLinks(links);
          paidLink = tempLink;
          createdTempLinkId = tempLink.id;
        } else {
          paidLink = links.find((l) => l.status === 'SUCCESS');
        }

        if (paidLink) {
          try {
            const account = accounts.find((a) => a.id === paidLink!.gatewayAccountId);
            const secret = account?.mchKey || '';
            const payload: Record<string, unknown> = {
              mchId: account?.mchId || 'MCH_EAGLE_SANDBOX_001',
              mchOrderNo: (paidLink as any).currentGatewayMchOrderNo || paidLink.merchantOrderNo,
              amount: paidLink.amountFormatted,
              status: 'pending', // late pending attempt
            };
            const { signature } = SignatureService.generateSignature(payload, secret);
            payload.sign = signature;

            const result = await PaymentOrchestrator.processWebhook(
              payload,
              JSON.stringify(payload),
              account?.adapter || 'eaglepay'
            );
            if (result.status !== 'IGNORED_DUPLICATE') {
              throw new Error(`Expected IGNORED_DUPLICATE, got ${result.status}`);
            }
            const recheck = Database.getPaymentLinks().find((l) => l.id === paidLink!.id);
            if (recheck?.status !== 'SUCCESS') {
              throw new Error(`Status was illegally downgraded to ${recheck?.status}`);
            }
          } finally {
            if (createdTempLinkId) {
              const cleaned = Database.getPaymentLinks().filter((l) => l.id !== createdTempLinkId);
              Database.savePaymentLinks(cleaned);
              const cleanedLogs = Database.getWebhookLogs().filter((w) => w.merchantOrderNo !== paidLink!.merchantOrderNo);
              Database.saveWebhookLogs(cleanedLogs);
            }
          }
        }
      }
    );

    // 12. Gateway Adapter Configuration Validation
    await run(
      'Gateway Adapter Configuration Validator',
      'Gateway',
      'Eagle Pay adapter must validate required mchId, mchKey, and valid Base URL',
      () => {
        const adapter = new EaglePayAdapter();
        const invalidConfig: Partial<GatewayAccount> = { mchId: '', mchKey: '' };
        const validation = adapter.validateConfiguration(invalidConfig);
        if (validation.isValid) throw new Error('Empty gateway configuration was approved');
        if (validation.errors.length < 3) throw new Error('Expected at least 3 validation errors for empty config');
      }
    );

    // 13. Manual Gateway: Smart Amount Tier & Hourly Velocity Routing
    await run(
      'Manual Gateway: Smart Amount Tier & Velocity Routing',
      'Manual Gateway Pro',
      'Smart amount-tier router should enforce min/max bounds and fail over past hourly-capped VPA slots',
      () => {
        const now = Date.now();
        const mockManualAcc: GatewayAccount = {
          id: 'gw_test_smart_route',
          name: 'Test Smart Manual',
          adapter: 'manual',
          baseUrl: '',
          mchId: 'MANUAL',
          mchKey: 'MANUAL',
          tradeType: 'MANUAL',
          notifyUrl: '',
          returnUrl: '',
          isSandbox: false,
          isActive: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          extraConfig: {
            manualConfig: {
              ...DEFAULT_MANUAL_GATEWAY_CONFIG,
              multiUpiRotationEnabled: true,
              upiRotationStrategy: 'smart_amount_tier',
              upiPool: [
                {
                  id: 'slot_a',
                  label: 'Low Tier A (Capped)',
                  upiId: 'tierA@okaxis',
                  dailyLimit: 0,
                  isActive: true,
                  minAmount: 100,
                  maxAmount: 2000,
                  hourlyTxLimit: 2,
                  recentTxTimestamps: [now - 1000, now - 500],
                  priority: 1,
                },
                {
                  id: 'slot_b',
                  label: 'Low Tier B (Open)',
                  upiId: 'tierB@okaxis',
                  dailyLimit: 0,
                  isActive: true,
                  minAmount: 100,
                  maxAmount: 2000,
                  hourlyTxLimit: 10,
                  recentTxTimestamps: [],
                  priority: 2,
                },
                {
                  id: 'slot_c',
                  label: 'High Tier C',
                  upiId: 'tierC@okicici',
                  dailyLimit: 0,
                  isActive: true,
                  minAmount: 2001,
                  maxAmount: 50000,
                  hourlyTxLimit: 10,
                  recentTxTimestamps: [],
                  priority: 1,
                },
              ],
            },
          },
        };

        const rSmall = PaymentOrchestrator.resolveManualUpi(mockManualAcc, 1500, false, false, { previewOnly: true });
        if (rSmall.upiId !== 'tierB@okaxis') {
          throw new Error(`Expected failover to tierB@okaxis when tierA hit hourly limit, got ${rSmall.upiId}`);
        }
        const rLarge = PaymentOrchestrator.resolveManualUpi(mockManualAcc, 5000, false, false, { previewOnly: true });
        if (rLarge.upiId !== 'tierC@okicici') {
          throw new Error(`Expected high-tier slot tierC@okicici for ₹5000, got ${rLarge.upiId}`);
        }
      }
    );

    // 14. Manual Fraud Guard: Strict 12-Digit UTR & Duplicate Pending UTR Blocking
    await run(
      'Manual Fraud Guard: Strict UTR & Pending Dedup',
      'Manual Gateway Pro',
      'Should reject non-12-digit UTRs in strict mode and block duplicate pending UTR submissions across links',
      () => {
        const origAccounts = Database.getGatewayAccounts();
        const origLinks = Database.getPaymentLinks();
        const origHistory = Database.getPaymentStatusHistory();
        const origAudit = Database.getAuditLogs();
        const origSettings = Database.getSystemSettings();
        const testGwId = `gw_test_guard_${Date.now()}`;
        const brandId = Database.getBrands()[0]?.id || 'brd_samvit_01';
        const customerId = Database.getCustomers()[0]?.id || 'cust_01';
        const adminId = Database.getAdmins()[0]?.id || 'adm_1';

        const testGw: GatewayAccount = {
          id: testGwId,
          name: 'Test Fraud Guard Gateway',
          adapter: 'manual',
          baseUrl: '',
          mchId: 'MANUAL',
          mchKey: 'MANUAL',
          tradeType: 'MANUAL',
          notifyUrl: '',
          returnUrl: '',
          isSandbox: false,
          isActive: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          extraConfig: {
            manualConfig: {
              ...DEFAULT_MANUAL_GATEWAY_CONFIG,
              utrValidationMode: 'strict_12_digit',
              blockDuplicateUtrPending: true,
              blockDuplicateScreenshotHash: true,
              screenshotMode: 'hidden',
              screenshotRequired: false,
            },
          },
        };

        const makeTestLink = (suffix: string): PaymentLink => ({
          id: `plink_fg_${suffix}_${Date.now()}`,
          token: `PAYFG${suffix}${Math.floor(100 + Math.random() * 899)}`,
          shortCode: `F${suffix}${Math.floor(1000 + Math.random() * 8999)}`,
          customerId,
          brandId,
          gatewayAccountId: testGwId,
          merchantOrderNo: `ORD_FG_${suffix}_${Date.now()}`,
          amount: 1200,
          amountFormatted: '1200.00',
          remainingAmount: 1200,
          currency: 'INR',
          description: 'Fraud guard test',
          status: 'PENDING',
          isEnabled: true,
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          createdByAdminId: adminId,
        });

        const l1 = makeTestLink('1');
        const l2 = makeTestLink('2');

        try {
          Database.saveSystemSettings({
            ...origSettings,
            featureFlags: { ...(origSettings.featureFlags || {}), manualGatewayGlobalEnabled: true } as any,
          });
          Database.saveGatewayAccounts([testGw, ...origAccounts]);
          Database.savePaymentLinks([l1, l2, ...origLinks]);

          const shortRes = PaymentOrchestrator.submitManualProof(l1.token, { utrNumber: '123456' });
          if (shortRes.success) {
            throw new Error('Strict 12-digit mode unexpectedly accepted short 6-digit UTR');
          }

          const validRes = PaymentOrchestrator.submitManualProof(l1.token, { utrNumber: '428910553129' });
          if (!validRes.success) {
            throw new Error(`Valid 12-digit UTR rejected: ${validRes.error}`);
          }

          const dupPendingRes = PaymentOrchestrator.submitManualProof(l2.token, { utrNumber: '428910553129' });
          if (dupPendingRes.success) {
            throw new Error('Duplicate pending UTR was unexpectedly accepted on second link');
          }
        } finally {
          Database.saveSystemSettings(origSettings);
          Database.savePaymentLinks(origLinks);
          Database.saveGatewayAccounts(origAccounts);
          Database.savePaymentStatusHistory(origHistory);
          Database.saveAuditLogs(origAudit);
        }
      }
    );

    // 15. Manual Fraud Guard: SHA-256 Duplicate Screenshot Hash Blocking
    await run(
      'Manual Fraud Guard: Duplicate Screenshot Hash',
      'Manual Gateway Pro',
      'Should compute SHA-256 screenshot hashes and reject reusing an identical proof image across orders',
      () => {
        const origAccounts = Database.getGatewayAccounts();
        const origLinks = Database.getPaymentLinks();
        const origHistory = Database.getPaymentStatusHistory();
        const origAudit = Database.getAuditLogs();
        const origSettings = Database.getSystemSettings();
        const testGwId = `gw_test_hash_${Date.now()}`;
        const brandId = Database.getBrands()[0]?.id || 'brd_samvit_01';
        const customerId = Database.getCustomers()[0]?.id || 'cust_01';
        const adminId = Database.getAdmins()[0]?.id || 'adm_1';

        const testGw: GatewayAccount = {
          id: testGwId,
          name: 'Test Screenshot Hash Gateway',
          adapter: 'manual',
          baseUrl: '',
          mchId: 'MANUAL',
          mchKey: 'MANUAL',
          tradeType: 'MANUAL',
          notifyUrl: '',
          returnUrl: '',
          isSandbox: false,
          isActive: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          extraConfig: {
            manualConfig: {
              ...DEFAULT_MANUAL_GATEWAY_CONFIG,
              utrValidationMode: 'flexible_min4',
              blockDuplicateScreenshotHash: true,
              screenshotMode: 'required',
              screenshotRequired: true,
            },
          },
        };

        const makeTestLink = (suffix: string): PaymentLink => ({
          id: `plink_sh_${suffix}_${Date.now()}`,
          token: `PAYSH${suffix}${Math.floor(100 + Math.random() * 899)}`,
          shortCode: `S${suffix}${Math.floor(1000 + Math.random() * 8999)}`,
          customerId,
          brandId,
          gatewayAccountId: testGwId,
          merchantOrderNo: `ORD_SH_${suffix}_${Date.now()}`,
          amount: 900,
          amountFormatted: '900.00',
          remainingAmount: 900,
          currency: 'INR',
          description: 'Screenshot hash dedup test',
          status: 'PENDING',
          isEnabled: true,
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          createdByAdminId: adminId,
        });

        const l1 = makeTestLink('1');
        const l2 = makeTestLink('2');
        const sharedImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

        try {
          Database.saveSystemSettings({
            ...origSettings,
            featureFlags: { ...(origSettings.featureFlags || {}), manualGatewayGlobalEnabled: true } as any,
          });
          Database.saveGatewayAccounts([testGw, ...origAccounts]);
          Database.savePaymentLinks([l1, l2, ...origLinks]);

          const first = PaymentOrchestrator.submitManualProof(l1.token, {
            utrNumber: '911122223333',
            screenshotDataUrl: sharedImage,
          });
          if (!first.success) {
            throw new Error(`First screenshot submission failed: ${first.error}`);
          }

          const second = PaymentOrchestrator.submitManualProof(l2.token, {
            utrNumber: '944455556666',
            screenshotDataUrl: sharedImage,
          });
          if (second.success) {
            throw new Error('Identical payment screenshot was accepted on a second order');
          }
        } finally {
          Database.saveSystemSettings(origSettings);
          Database.savePaymentLinks(origLinks);
          Database.saveGatewayAccounts(origAccounts);
          Database.savePaymentStatusHistory(origHistory);
          Database.saveAuditLogs(origAudit);
        }
      }
    );

    // 16. Manual Auto-Reconcile: Unique Paisa SMS Instant Approval
    await run(
      'Manual Auto-Reconcile: Unique Paisa SMS Match',
      'Manual Gateway Pro',
      'Should compute deterministic unique-paisa exact payable amount and auto-approve matching bank SMS to SUCCESS',
      async () => {
        const origAccounts = Database.getGatewayAccounts();
        const origLinks = Database.getPaymentLinks();
        const origTx = Database.getTransactions();
        const origHistory = Database.getPaymentStatusHistory();
        const origAudit = Database.getAuditLogs();
        const origBankLogs = Database.getBankAlertSyncLogs();
        const origSettings = Database.getSystemSettings();
        const testGwId = `gw_test_paisa_${Date.now()}`;
        const brandId = Database.getBrands()[0]?.id || 'brd_samvit_01';
        const customerId = Database.getCustomers()[0]?.id || 'cust_01';
        const adminId = Database.getAdmins()[0]?.id || 'adm_1';

        const testGw: GatewayAccount = {
          id: testGwId,
          name: 'Test Unique Paisa Gateway',
          adapter: 'manual',
          baseUrl: '',
          mchId: 'MANUAL',
          mchKey: 'MANUAL',
          tradeType: 'MANUAL',
          notifyUrl: '',
          returnUrl: '',
          isSandbox: false,
          isActive: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          extraConfig: {
            manualConfig: {
              ...DEFAULT_MANUAL_GATEWAY_CONFIG,
              uniquePaisaEnabled: true,
              uniquePaisaMode: 'deterministic_link',
              convenienceFeeEnabled: false,
            },
          },
        };

        const testLink: PaymentLink = {
          id: `plink_paisa_${Date.now()}`,
          token: `PAYPS${Math.floor(1000 + Math.random() * 8999)}`,
          shortCode: `P${Math.floor(10000 + Math.random() * 89999)}`,
          customerId,
          brandId,
          gatewayAccountId: testGwId,
          merchantOrderNo: `ORD_PS_${Date.now()}`,
          amount: 1000,
          amountFormatted: '1000.00',
          remainingAmount: 1000,
          currency: 'INR',
          description: 'Unique paisa SMS auto-match test',
          status: 'PENDING',
          isEnabled: true,
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          createdByAdminId: adminId,
        };

        const pricing = PaymentOrchestrator.computeManualCheckoutPricing(testLink, testGw, 1000);
        if (pricing.uniquePaisaOffset <= 0 || Number.isInteger(pricing.exactPayableAmount)) {
          throw new Error(`Expected non-integer unique paisa amount, got ${pricing.exactPayableAmount}`);
        }
        testLink.uniquePaisaOffset = pricing.uniquePaisaOffset;
        testLink.exactPayableAmount = pricing.exactPayableAmount;

        try {
          Database.saveSystemSettings({
            ...origSettings,
            featureFlags: {
              ...(origSettings.featureFlags || {}),
              manualGatewayGlobalEnabled: true,
              bankUtrAutoMatchEnabled: true,
            } as any,
          });
          Database.saveGatewayAccounts([testGw, ...origAccounts]);
          Database.savePaymentLinks([testLink, ...origLinks]);

          const sms = `Your A/C XX4321 credited by INR ${pricing.exactPayableAmount.toFixed(2)} via UPI Ref 499988887777.`;
          const res = await BankAlertParser.parseAndMatchBatch([sms], 'admin_batch', {
            autoApprove: true,
            actor: 'Automated Test Suite',
          });

          if (res.summary.autoApproved !== 1) {
            throw new Error(`Expected 1 autoApproved SMS match, got ${JSON.stringify(res.summary)}`);
          }

          const updated = Database.getPaymentLinks().find((l) => l.id === testLink.id);
          if (!updated || updated.status !== 'SUCCESS' || updated.remainingAmount !== 0) {
            throw new Error(`Link did not auto-settle to SUCCESS/0 remaining (got ${updated?.status}, rem ${updated?.remainingAmount})`);
          }
        } finally {
          Database.saveSystemSettings(origSettings);
          Database.savePaymentLinks(origLinks);
          Database.saveGatewayAccounts(origAccounts);
          Database.saveTransactions(origTx);
          Database.savePaymentStatusHistory(origHistory);
          Database.saveAuditLogs(origAudit);
          Database.saveBankAlertSyncLogs(origBankLogs);
        }
      }
    );

    const total = results.length;
    const passed = results.filter((r) => r.passed).length;
    const failed = total - passed;

    return { total, passed, failed, results };
  }
}
