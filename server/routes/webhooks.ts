import { Router, Request, Response } from 'express';
import { PaymentOrchestrator } from '../services/PaymentOrchestrator.js';
import { Database } from '../db/database.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/authMiddleware.js';
import { SignatureService } from '../services/SignatureService.js';
import { BankAlertParser } from '../services/BankAlertParser.js';
import { FeatureService } from '../services/FeatureService.js';
import { TelegramBotService } from '../services/TelegramBotService.js';

export const webhookRouter = Router();

// Telegram Inline Approval Callback Webhook: POST /webhooks/telegram
webhookRouter.post('/telegram', async (req: Request, res: Response): Promise<void> => {
  const tgConfig = FeatureService.getTelegramConfig(true);
  if (tgConfig.webhookSecret) {
    const incomingSecret = String(req.headers['x-telegram-bot-api-secret-token'] || '');
    if (incomingSecret !== tgConfig.webhookSecret) {
      res.status(401).json({ ok: false, error: 'Invalid Telegram webhook secret.' });
      return;
    }
  }

  try {
    const update = req.body || {};
    const cb = update.callback_query;
    if (cb && typeof cb.data === 'string' && tgConfig.botToken) {
      const [action, linkId] = cb.data.split(':');
      if ((action === 'approve' || action === 'reject') && linkId && tgConfig.allowInlineApproval) {
        const result = PaymentOrchestrator.verifyManualPayment(linkId, {
          action: action === 'approve' ? 'approve' : 'reject',
          note: `${action === 'approve' ? 'Approved' : 'Rejected'} via Telegram Admin Bot`,
          adminId: 'telegram_bot',
          adminUsername: `tg:${cb.from?.username || cb.from?.first_name || 'admin'}`,
        });

        await TelegramBotService.answerCallback(
          tgConfig.botToken,
          cb.id,
          result.success
            ? `Payment ${action === 'approve' ? 'Approved ✅' : 'Rejected ❌'}`
            : result.error || 'Action failed'
        );

        if (result.success && cb.message?.chat?.id && cb.message?.message_id) {
          await TelegramBotService.editMessageAfterAction(
            tgConfig.botToken,
            cb.message.chat.id,
            cb.message.message_id,
            `${action === 'approve' ? '✅ Approved' : '❌ Rejected'} by @${cb.from?.username || cb.from?.first_name || 'admin'}`,
            Boolean(cb.message.photo)
          );
        }
      }
    }
  } catch (err) {
    console.error('[TelegramWebhook] error:', err);
  }

  res.json({ ok: true });
});

// Automated Bank/UPI Alert Email/SMS Webhook: POST /webhooks/bank-alert
webhookRouter.post('/bank-alert', async (req: Request, res: Response): Promise<void> => {
  const settings = Database.getSystemSettings();
  if (settings.webhookSecretKey) {
    const providedSecret = String(req.headers['x-webhook-secret'] || req.query.secret || '').trim();
    if (providedSecret !== settings.webhookSecretKey) {
      res.status(401).json({ success: false, error: 'Invalid webhook secret.' });
      return;
    }
  }

  try {
    const body = req.body || {};
    const texts: string[] = [];
    if (Array.isArray(body.alerts)) {
      for (const a of body.alerts) {
        if (typeof a === 'string') texts.push(a);
        else if (a && (a.text || a.message || a.rawText)) texts.push(String(a.text || a.message || a.rawText));
      }
    } else if (typeof body === 'string') {
      texts.push(body);
    } else if (body.text || body.rawText || body.message || body.body) {
      texts.push(String(body.text || body.rawText || body.message || body.body));
    }

    if (texts.length === 0) {
      res.status(400).json({ success: false, error: 'Missing alert text or alerts array.' });
      return;
    }

    const result = await BankAlertParser.parseAndMatchBatch(texts, 'webhook', {
      autoApprove: body.autoApprove !== undefined ? Boolean(body.autoApprove) : undefined,
      actor: 'Bank Alert Webhook',
    });

    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message || 'Bank alert sync failed.' });
  }
});

// Dedicated Eagle Pay Callback Endpoint: GET/POST /webhooks/eaglepay
webhookRouter.all('/eaglepay', async (req: Request, res: Response): Promise<void> => {
  const payload = req.method === 'GET' ? req.query : { ...req.query, ...req.body };
  const rawBody = (req as any).rawBody || (typeof req.body === 'string' ? req.body : JSON.stringify(payload));

  const result = await PaymentOrchestrator.processWebhook(payload, rawBody, 'eaglepay');

  res.status(result.httpCode);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(result.responseBody);
});

// Dedicated Razorpay Webhook Endpoint: POST /webhooks/razorpay
webhookRouter.post('/razorpay', async (req: Request, res: Response): Promise<void> => {
  const payload = req.body || {};
  payload.signature = req.headers['x-razorpay-signature'] || payload.signature;
  const rawBody = (req as any).rawBody || JSON.stringify(payload);

  const result = await PaymentOrchestrator.processWebhook(payload, rawBody, 'razorpay');

  res.status(result.httpCode).json({ status: result.status, message: result.responseBody });
});

// Dedicated Cashfree Webhook Endpoint: POST /webhooks/cashfree
webhookRouter.post('/cashfree', async (req: Request, res: Response): Promise<void> => {
  const payload = req.body || {};
  payload.signature = req.headers['x-webhook-signature'] || payload.signature;
  const rawBody = (req as any).rawBody || JSON.stringify(payload);

  const result = await PaymentOrchestrator.processWebhook(payload, rawBody, 'cashfree');

  res.status(result.httpCode).json({ status: result.status, message: result.responseBody });
});

// Dedicated PayU Callback Endpoint: POST /webhooks/payu
webhookRouter.all('/payu', async (req: Request, res: Response): Promise<void> => {
  const payload = req.method === 'GET' ? req.query : { ...req.query, ...req.body };
  const rawBody = (req as any).rawBody || JSON.stringify(payload);

  const result = await PaymentOrchestrator.processWebhook(payload, rawBody, 'payu');

  // PayU expects 200 or redirect to returnUrl
  if (req.method === 'POST' && (payload.surl || payload.furl)) {
    const targetUrl = result.status === 'SUCCESS' ? String(payload.surl) : String(payload.furl);
    if (targetUrl && targetUrl.startsWith('http')) {
      res.redirect(targetUrl);
      return;
    }
  }

  res.status(result.httpCode).send(result.responseBody);
});

// Admin Inspection: GET /api/webhooks/logs
webhookRouter.get('/logs', requireAuth('read_only'), (req: AuthenticatedRequest, res: Response): void => {
  const logs = Database.getWebhookLogs();
  res.json({ success: true, logs });
});

// Admin Simulator: POST /api/webhooks/simulate
// Allows testing callback delivery, signature calculation, and state updates safely
webhookRouter.post('/simulate', requireAuth('operator'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { paymentLinkId, simulatedStatus, orderNo, tamperedSignature } = req.body;

  const links = Database.getPaymentLinks();
  const link = links.find((l) => l.id === paymentLinkId);

  if (!link) {
    res.status(404).json({ success: false, error: 'Payment link not found.' });
    return;
  }

  const accounts = Database.getGatewayAccounts();
  const account = accounts.find((a) => a.id === link.gatewayAccountId);

  if (!account) {
    res.status(400).json({ success: false, error: 'Gateway account not configured for this link.' });
    return;
  }

  const payload: Record<string, unknown> = {
    mchId: account.mchId,
    orderNo: orderNo || `SIM-CALLBACK-${Date.now()}`,
    mchOrderNo: link.merchantOrderNo,
    amount: link.amountFormatted,
    currency: link.currency,
    status: simulatedStatus || 'success',
    tradeType: account.tradeType || 'INRUPI',
    paidAt: new Date().toISOString(),
  };

  // Generate legitimate signature using secret key
  const { signature, rawString } = SignatureService.generateSignature(payload, account.mchKey);

  if (tamperedSignature) {
    payload.sign = 'TAMPERED_BAD_SIGNATURE_999999999';
  } else {
    payload.sign = signature;
  }

  const rawJson = JSON.stringify(payload, null, 2);
  const result = await PaymentOrchestrator.processWebhook(payload, rawJson, account.adapter);

  const recentLogs = Database.getWebhookLogs();
  const createdLog = recentLogs.find((l) => l.id === result.logId);

  res.json({
    success: true,
    simulationResult: {
      httpCode: result.httpCode,
      responseBody: result.responseBody,
      status: result.status,
      rawString,
      generatedSign: signature,
      payloadSent: payload,
      logEntry: createdLog,
    },
  });
});
