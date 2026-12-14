import { Database } from '../db/database.js';
import { PaymentLink, TelegramBotConfig } from '../types.js';
import { FeatureService } from './FeatureService.js';

const TELEGRAM_API_BASE = 'https://api.telegram.org';
const TOKEN_REGEX = /^\d+:[A-Za-z0-9_-]{20,}$/;

export class TelegramBotService {
  public static isValidBotToken(token?: string): boolean {
    if (!token) return false;
    return TOKEN_REGEX.test(token.trim());
  }

  private static async callBotApi(
    botToken: string,
    method: string,
    body?: Record<string, unknown>
  ): Promise<{ ok: boolean; result?: any; description?: string }> {
    if (!this.isValidBotToken(botToken)) {
      return { ok: false, description: 'Invalid Telegram Bot Token format (expected 123456:ABC-DEF...).' };
    }
    const cleanMethod = method.replace(/[^a-zA-Z0-9_]/g, '');
    const url = `${TELEGRAM_API_BASE}/bot${botToken.trim()}/${cleanMethod}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const resp = await fetch(url, {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const data: any = await resp.json().catch(() => ({}));
      return {
        ok: Boolean(data?.ok),
        result: data?.result,
        description: data?.description || (!resp.ok ? `HTTP ${resp.status}` : undefined),
      };
    } catch (err: any) {
      return {
        ok: false,
        description: err?.name === 'AbortError' ? 'Telegram API request timed out.' : err?.message || 'Network error',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  public static async testBot(tokenOverride?: string): Promise<{
    success: boolean;
    bot?: { id: number; username: string; firstName: string };
    error?: string;
  }> {
    const config = FeatureService.getTelegramConfig(true);
    const token = (tokenOverride && tokenOverride.trim()) || config.botToken || '';
    if (!token) {
      return { success: false, error: 'Please paste your Telegram Bot Token from @BotFather first.' };
    }
    const resp = await this.callBotApi(token, 'getMe');
    if (!resp.ok || !resp.result) {
      return { success: false, error: resp.description || 'Failed to verify Bot Token with Telegram.' };
    }
    return {
      success: true,
      bot: {
        id: resp.result.id,
        username: resp.result.username,
        firstName: resp.result.first_name,
      },
    };
  }

  public static async fetchRecentChats(tokenOverride?: string): Promise<{
    success: boolean;
    chats: Array<{ chatId: string; title: string; type: string; username?: string }>;
    error?: string;
  }> {
    const config = FeatureService.getTelegramConfig(true);
    const token = (tokenOverride && tokenOverride.trim()) || config.botToken || '';
    if (!token) {
      return { success: false, chats: [], error: 'Please enter a Bot Token first.' };
    }
    const resp = await this.callBotApi(token, 'getUpdates', { limit: 30 });
    if (!resp.ok) {
      return { success: false, chats: [], error: resp.description || 'Unable to fetch updates.' };
    }

    const seen = new Map<string, { chatId: string; title: string; type: string; username?: string }>();
    const updates = Array.isArray(resp.result) ? resp.result : [];
    for (const upd of updates) {
      const chat =
        upd?.message?.chat ||
        upd?.channel_post?.chat ||
        upd?.my_chat_member?.chat ||
        upd?.callback_query?.message?.chat;
      if (chat && chat.id !== undefined) {
        const idStr = String(chat.id);
        if (!seen.has(idStr)) {
          const title =
            chat.title ||
            [chat.first_name, chat.last_name].filter(Boolean).join(' ') ||
            chat.username ||
            `Chat ${idStr}`;
          seen.set(idStr, {
            chatId: idStr,
            title,
            type: chat.type || 'private',
            username: chat.username,
          });
        }
      }
    }

    return {
      success: true,
      chats: Array.from(seen.values()),
    };
  }

  public static async setWebhook(publicBaseUrl: string): Promise<{ success: boolean; error?: string }> {
    const config = FeatureService.getTelegramConfig(true);
    if (!config.botToken || !this.isValidBotToken(config.botToken)) {
      return { success: false, error: 'Valid Telegram Bot Token required before registering webhook.' };
    }
    const secret = config.webhookSecret || '';
    const webhookUrl = `${publicBaseUrl.replace(/\/+$/, '')}/webhooks/telegram`;
    const resp = await this.callBotApi(config.botToken, 'setWebhook', {
      url: webhookUrl,
      secret_token: secret || undefined,
      allowed_updates: ['message', 'callback_query'],
    });
    return resp.ok ? { success: true } : { success: false, error: resp.description };
  }

  public static async sendMessageToAllChats(
    text: string,
    options?: {
      replyMarkup?: Record<string, unknown>;
      tokenOverride?: string;
      chatIdsOverride?: string[];
    }
  ): Promise<{ sentCount: number; errors: string[] }> {
    const config = FeatureService.getTelegramConfig(true);
    const token = (options?.tokenOverride || config.botToken || '').trim();
    const chatIds =
      options?.chatIdsOverride && options.chatIdsOverride.length > 0
        ? options.chatIdsOverride
        : config.chatIds;

    if (!this.isValidBotToken(token) || !Array.isArray(chatIds) || chatIds.length === 0) {
      return { sentCount: 0, errors: ['Bot token or target Chat IDs missing.'] };
    }

    let sentCount = 0;
    const errors: string[] = [];

    for (const chatId of chatIds) {
      const cleanId = String(chatId).trim();
      if (!cleanId) continue;
      const resp = await this.callBotApi(token, 'sendMessage', {
        chat_id: cleanId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: options?.replyMarkup,
      });
      if (resp.ok) {
        sentCount++;
      } else {
        errors.push(`${cleanId}: ${resp.description || 'Failed'}`);
      }
    }

    return { sentCount, errors };
  }

  public static async notifyEvent(
    eventKey: keyof TelegramBotConfig['events'],
    htmlMessage: string,
    inlineLinkId?: string
  ): Promise<void> {
    try {
      const flags = FeatureService.getFeatureFlags();
      const config = FeatureService.getTelegramConfig(true);
      if (!flags.telegramBotEnabled || !config.enabled || !config.events?.[eventKey]) {
        return;
      }
      if (!config.botToken || !Array.isArray(config.chatIds) || config.chatIds.length === 0) {
        return;
      }

      const replyMarkup =
        inlineLinkId && config.allowInlineApproval
          ? {
              inline_keyboard: [
                [
                  { text: 'Approve Payment ✅', callback_data: `approve:${inlineLinkId}` },
                  { text: 'Reject Proof ❌', callback_data: `reject:${inlineLinkId}` },
                ],
              ],
            }
          : undefined;

      await this.sendMessageToAllChats(htmlMessage, { replyMarkup });
    } catch (err) {
      console.error('[TelegramBot] notifyEvent error:', err);
    }
  }

  public static async sendProofPhotoNotification(
    link: PaymentLink,
    paidNow: number,
    utr: string
  ): Promise<void> {
    try {
      const flags = FeatureService.getFeatureFlags();
      const config = FeatureService.getTelegramConfig(true);
      if (!flags.telegramBotEnabled || !config.enabled || !config.events.proof_submitted) {
        return;
      }
      if (!config.botToken || !this.isValidBotToken(config.botToken) || config.chatIds.length === 0) {
        return;
      }

      const customer = Database.getCustomers().find((c) => c.id === link.customerId);
      const brand = Database.getBrands().find((b) => b.id === link.brandId);
      const caption = [
        `<b>📥 New UPI Payment Proof Submitted</b>`,
        `<b>Brand:</b> ${brand?.name || 'Portal'}`,
        `<b>Customer:</b> ${customer?.fullName || 'Customer'} (${customer?.mobile || 'N/A'})`,
        `<b>Amount Paid:</b> ₹${paidNow.toFixed(2)} (Total Due: ₹${link.amountFormatted})`,
        `<b>UTR Ref:</b> <code>${utr}</code>`,
        link.assignedUpiId ? `<b>UPI Pool ID:</b> <code>${link.assignedUpiId}</code>` : '',
        `<b>Link Token:</b> <code>${link.token}</code>`,
      ]
        .filter(Boolean)
        .join('\n');

      const replyMarkup = config.allowInlineApproval
        ? {
            inline_keyboard: [
              [
                { text: 'Approve Payment ✅', callback_data: `approve:${link.id}` },
                { text: 'Reject Proof ❌', callback_data: `reject:${link.id}` },
              ],
            ],
          }
        : undefined;

      const dataUrl =
        link.manualSubmission?.screenshotDataUrl ||
        link.manualSubmission?.screenshots?.[0]?.dataUrl ||
        '';
      const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);

      if (!match) {
        await this.sendMessageToAllChats(caption, { replyMarkup });
        return;
      }

      const mimeType = match[1];
      const ext = mimeType.includes('png') ? 'png' : 'jpg';
      const imgBuf = Buffer.from(match[2], 'base64');

      for (const chatId of config.chatIds) {
        const cleanId = String(chatId).trim();
        if (!cleanId) continue;

        const form = new FormData();
        form.append('chat_id', cleanId);
        form.append('caption', caption);
        form.append('parse_mode', 'HTML');
        if (replyMarkup) {
          form.append('reply_markup', JSON.stringify(replyMarkup));
        }
        form.append('photo', new Blob([imgBuf], { type: mimeType }), `proof_${link.token}.${ext}`);

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
          const url = `${TELEGRAM_API_BASE}/bot${config.botToken.trim()}/sendPhoto`;
          const resp = await fetch(url, { method: 'POST', body: form, signal: controller.signal });
          if (!resp.ok) {
            await this.callBotApi(config.botToken, 'sendMessage', {
              chat_id: cleanId,
              text: caption,
              parse_mode: 'HTML',
              reply_markup: replyMarkup,
            });
          }
        } catch {
          await this.callBotApi(config.botToken, 'sendMessage', {
            chat_id: cleanId,
            text: caption,
            parse_mode: 'HTML',
            reply_markup: replyMarkup,
          });
        } finally {
          clearTimeout(timer);
        }
      }
    } catch (err) {
      console.error('[TelegramBot] sendProofPhotoNotification error:', err);
    }
  }

  public static async answerCallback(
    botToken: string,
    callbackQueryId: string,
    text: string
  ): Promise<void> {
    await this.callBotApi(botToken, 'answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      text,
      show_alert: true,
    });
  }

  public static async editMessageAfterAction(
    botToken: string,
    chatId: string | number,
    messageId: number,
    statusLine: string,
    hasPhoto: boolean
  ): Promise<void> {
    if (hasPhoto) {
      await this.callBotApi(botToken, 'editMessageReplyMarkup', {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: { inline_keyboard: [] },
      });
      await this.callBotApi(botToken, 'sendMessage', {
        chat_id: chatId,
        text: statusLine,
        parse_mode: 'HTML',
        reply_to_message_id: messageId,
      });
    } else {
      await this.callBotApi(botToken, 'editMessageReplyMarkup', {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: { inline_keyboard: [] },
      });
      await this.callBotApi(botToken, 'sendMessage', {
        chat_id: chatId,
        text: statusLine,
        parse_mode: 'HTML',
        reply_to_message_id: messageId,
      });
    }
  }
}
