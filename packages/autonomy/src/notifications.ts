import { spawn } from "node:child_process";
import crypto from "node:crypto";
import {
  sanitizeUntrustedOutput,
  type LocalRuntime,
  type RuntimeEvent,
} from "@relay/local-runtime";

export type NotificationChannel = "desktop" | "sound" | "telegram";

export type NotificationEventType =
  | "task_completed"
  | "task_failed"
  | "task_timeout"
  | "project_completed"
  | "approval_required"
  | "agent_crash"
  | "runtime_failure"
  | "stalled_execution"
  | "recovery"
  | "test_notification";

export interface NotificationSettings {
  desktopEnabled: boolean;
  soundEnabled: boolean;
  soundVolume: number;
  telegramEnabled: boolean;
  telegramChatId: string | null;
  enabledEvents: NotificationEventType[];
}

export interface NotificationEvent {
  /** Stable event identifier used for duplicate prevention (idempotent per channel). */
  eventKey: string;
  type: NotificationEventType;
  title: string;
  body: string;
  projectId?: string;
  taskId?: string;
}

export interface TransportOutcome {
  ok: boolean;
  error?: string;
}

export interface DesktopNotifier {
  deliver(input: { title: string; body: string }): Promise<TransportOutcome>;
}

export interface SoundPlayer {
  play(input: { volume: number; eventType: NotificationEventType }): Promise<TransportOutcome>;
}

export interface TelegramSender {
  send(input: { botToken: string; chatId: string; text: string }): Promise<TransportOutcome>;
}

export interface TelegramConfigProvider {
  getBotToken(): string | undefined;
  getChatId(): string | undefined;
}

export interface NotificationDeliveryRecord {
  id: string;
  eventKey: string;
  channel: NotificationChannel;
  eventType: NotificationEventType;
  projectId: string | null;
  taskId: string | null;
  status: "pending" | "delivered" | "failed" | "skipped";
  attempts: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  desktopEnabled: true,
  soundEnabled: true,
  soundVolume: 70,
  telegramEnabled: false,
  telegramChatId: null,
  enabledEvents: [
    "task_completed",
    "task_failed",
    "task_timeout",
    "project_completed",
    "approval_required",
    "agent_crash",
    "runtime_failure",
    "stalled_execution",
    "recovery",
  ],
};

const SETTINGS_KEY = "notifications";
const MAX_RETRY_ATTEMPTS = 5;

function nowIso(): string {
  return new Date().toISOString();
}

function encodePowerShell(script: string): string {
  return Buffer.from(script, "utf16le").toString("base64");
}

function runPowerShell(script: string, timeoutMs = 10_000): Promise<TransportOutcome> {
  return new Promise((resolve) => {
    try {
      const child = spawn(
        "powershell.exe",
        [
          "-STA",
          "-NoProfile",
          "-NonInteractive",
          "-ExecutionPolicy",
          "Bypass",
          "-EncodedCommand",
          encodePowerShell(script),
        ],
        { shell: false, windowsHide: true, stdio: "ignore" },
      );
      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // ignore
        }
        resolve({ ok: false, error: "PowerShell notification timed out" });
      }, timeoutMs);
      child.once("error", (err) => {
        clearTimeout(timer);
        resolve({ ok: false, error: err.message });
      });
      child.once("exit", (code) => {
        clearTimeout(timer);
        resolve(
          code === 0
            ? { ok: true }
            : { ok: false, error: `PowerShell exited with code ${String(code)}` },
        );
      });
    } catch (err) {
      resolve({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });
}

/** Default Windows desktop toast via WinForms NotifyIcon; unavailable on other platforms. */
export function createWindowsDesktopNotifier(): DesktopNotifier {
  return {
    async deliver({ title, body }): Promise<TransportOutcome> {
      if (process.platform !== "win32") {
        return { ok: false, error: "Desktop notifications require Windows" };
      }
      const safeTitle = title.replace(/[<>'"`$]/g, "").slice(0, 100);
      const safeBody = body.replace(/[<>'"`$]/g, "").slice(0, 400);
      const script = [
        "Add-Type -AssemblyName System.Windows.Forms",
        "Add-Type -AssemblyName System.Drawing",
        "$n = New-Object System.Windows.Forms.NotifyIcon",
        "$n.Icon = [System.Drawing.SystemIcons]::Information",
        "$n.Visible = $true",
        `$n.ShowBalloonTip(5000, ${JSON.stringify(safeTitle)}, ${JSON.stringify(safeBody)}, [System.Windows.Forms.ToolTipIcon]::Info)`,
        "Start-Sleep -Milliseconds 6500",
        "$n.Dispose()",
      ].join("; ");
      return runPowerShell(script);
    },
  };
}

/** Default Windows sound player with configurable volume via WPF MediaPlayer. */
export function createWindowsSoundPlayer(): SoundPlayer {
  return {
    async play({ volume }): Promise<TransportOutcome> {
      if (process.platform !== "win32") {
        return { ok: false, error: "Desktop sound requires Windows" };
      }
      const clamped = Math.max(0, Math.min(1, volume));
      if (clamped <= 0) {
        return { ok: true };
      }
      const script = [
        "Add-Type -AssemblyName PresentationCore",
        "$p = New-Object System.Windows.Media.MediaPlayer",
        "$p.Open([uri]'C:\\Windows\\Media\\Windows Notify System Generic.wav')",
        `$p.Volume = ${clamped.toFixed(2)}`,
        "$p.Play()",
        "Start-Sleep -Milliseconds 900",
        "$p.Stop()",
        "$p.Close()",
      ].join("; ");
      return runPowerShell(script);
    },
  };
}

/** Default Telegram Bot API sender using fetch. Token is never logged or persisted. */
export function createTelegramSender(fetchImpl: typeof fetch = fetch): TelegramSender {
  return {
    async send({ botToken, chatId, text }): Promise<TransportOutcome> {
      try {
        const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
        const response = await fetchImpl(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
        });
        if (!response.ok) {
          return { ok: false, error: `Telegram API returned HTTP ${response.status}` };
        }
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, error: sanitizeUntrustedOutput(message, 256).text };
      }
    },
  };
}

export interface NotificationServiceOptions {
  desktopNotifier?: DesktopNotifier;
  soundPlayer?: SoundPlayer;
  telegramSender?: TelegramSender;
  getTelegramBotToken?: () => string | undefined;
  telegramCredentialStore?: {
    setSecret(
      scope: "runtime",
      name: string,
      secret: string,
    ): Promise<{ windowsDpapiProtected?: boolean }>;
    getSecret(scope: "runtime", name: string): Promise<string | null>;
    deleteSecret(scope: "runtime", name: string): Promise<boolean>;
  };
  env?: Readonly<Record<string, string | undefined>>;
}

/**
 * Notification system with three independent channels (desktop, sound, telegram),
 * persisted settings, duplicate prevention, and idempotent retries.
 * Disabling one channel never disables another.
 */
export class NotificationService {
  private readonly runtime: LocalRuntime;
  private readonly desktopNotifier: DesktopNotifier;
  private readonly soundPlayer: SoundPlayer;
  private readonly telegramSender: TelegramSender;
  private readonly getBotToken: () => string | undefined;
  private readonly telegramCredentialStore?: NotificationServiceOptions["telegramCredentialStore"];
  private unsubscribe?: () => void;

  constructor(runtime: LocalRuntime, options: NotificationServiceOptions = {}) {
    this.runtime = runtime;
    this.desktopNotifier = options.desktopNotifier ?? createWindowsDesktopNotifier();
    this.soundPlayer = options.soundPlayer ?? createWindowsSoundPlayer();
    this.telegramSender = options.telegramSender ?? createTelegramSender();
    this.telegramCredentialStore = options.telegramCredentialStore;
    const env = options.env ?? process.env;
    this.getBotToken =
      options.getTelegramBotToken ?? (() => env.RELAY_TELEGRAM_BOT_TOKEN?.trim() || undefined);
  }

  public getSettings(): NotificationSettings {
    const row = this.runtime.database.db
      .prepare("SELECT value_json FROM notification_settings WHERE setting_key = ?")
      .get(SETTINGS_KEY) as { value_json: string } | undefined;
    if (!row) {
      return {
        ...DEFAULT_NOTIFICATION_SETTINGS,
        enabledEvents: [...DEFAULT_NOTIFICATION_SETTINGS.enabledEvents],
      };
    }
    const parsed = JSON.parse(row.value_json) as Partial<NotificationSettings>;
    return {
      ...DEFAULT_NOTIFICATION_SETTINGS,
      ...parsed,
      soundVolume:
        typeof parsed.soundVolume === "number" && Number.isFinite(parsed.soundVolume)
          ? Math.max(0, Math.min(100, parsed.soundVolume))
          : DEFAULT_NOTIFICATION_SETTINGS.soundVolume,
      enabledEvents: Array.isArray(parsed.enabledEvents)
        ? (parsed.enabledEvents as NotificationEventType[])
        : [...DEFAULT_NOTIFICATION_SETTINGS.enabledEvents],
    };
  }

  public updateSettings(patch: Partial<NotificationSettings>): NotificationSettings {
    const current = this.getSettings();
    const next: NotificationSettings = {
      desktopEnabled: patch.desktopEnabled ?? current.desktopEnabled,
      soundEnabled: patch.soundEnabled ?? current.soundEnabled,
      soundVolume:
        patch.soundVolume !== undefined
          ? Math.max(0, Math.min(100, patch.soundVolume))
          : current.soundVolume,
      telegramEnabled: patch.telegramEnabled ?? current.telegramEnabled,
      telegramChatId:
        patch.telegramChatId !== undefined
          ? patch.telegramChatId && patch.telegramChatId.trim().length > 0
            ? patch.telegramChatId.trim()
            : null
          : current.telegramChatId,
      enabledEvents: patch.enabledEvents
        ? [...new Set(patch.enabledEvents)]
        : current.enabledEvents,
    };

    this.runtime.database.db
      .prepare(
        `INSERT INTO notification_settings (setting_key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(setting_key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      )
      .run(SETTINGS_KEY, JSON.stringify(next), nowIso());

    this.runtime.auditLog.record({
      actor: "user",
      action: "notifications.settings.update",
      target: "notifications",
      outcome: "success",
      detail: `desktop=${String(next.desktopEnabled)} sound=${String(next.soundEnabled)} volume=${next.soundVolume} telegram=${String(next.telegramEnabled)}`,
    });

    return next;
  }

  private async getTelegramCredentials(): Promise<{ botToken?: string; chatId?: string }> {
    let botToken: string | undefined;
    let chatId: string | undefined;
    if (this.telegramCredentialStore) {
      botToken =
        (await this.telegramCredentialStore
          .getSecret("runtime", "telegram-bot-token")
          .catch(() => null)) ?? undefined;
      chatId =
        (await this.telegramCredentialStore
          .getSecret("runtime", "telegram-chat-id")
          .catch(() => null)) ?? undefined;
    }
    if (!botToken) {
      botToken = this.getBotToken();
    }
    if (!chatId) {
      chatId = this.getSettings().telegramChatId ?? this.getBotTokenChatFallback();
    }
    return {
      ...(botToken ? { botToken } : {}),
      ...(chatId ? { chatId } : {}),
    };
  }

  public async getTelegramStatus(): Promise<{
    configured: boolean;
    chatIdMasked: string | null;
  }> {
    const credentials = await this.getTelegramCredentials();
    const chatId = credentials.chatId ?? null;
    const chatIdMasked = chatId ? (chatId.length <= 4 ? "****" : `****${chatId.slice(-4)}`) : null;
    return { configured: Boolean(credentials.botToken && chatId), chatIdMasked };
  }

  public async connectTelegram(
    botToken: string,
    chatId: string,
  ): Promise<{ configured: boolean; chatIdMasked: string | null }> {
    const cleanToken = botToken.trim();
    const cleanChatId = chatId.trim();
    if (!cleanToken || !cleanChatId) {
      throw new Error("Telegram bot token and chat ID are required");
    }
    if (!this.telegramCredentialStore) {
      throw new Error("Secure Telegram credential storage is unavailable");
    }
    try {
      const response = await fetch(`https://api.telegram.org/bot${cleanToken}/getMe`, {
        method: "GET",
        headers: { accept: "application/json" },
      });
      if (!response.ok) {
        throw new Error(`Telegram bot verification returned HTTP ${response.status}`);
      }
    } catch (err) {
      throw new Error(
        err instanceof Error
          ? `Telegram bot verification failed: ${err.message}`
          : "Telegram bot verification failed",
        { cause: err },
      );
    }
    const testSend = await this.telegramSender.send({
      botToken: cleanToken,
      chatId: cleanChatId,
      text: "PROJECT RELAY — Telegram connection verification",
    });
    if (!testSend.ok) {
      throw new Error(testSend.error ?? "Telegram chat verification failed");
    }
    const tokenMetadata = await this.telegramCredentialStore.setSecret(
      "runtime",
      "telegram-bot-token",
      cleanToken,
    );
    if (process.platform === "win32" && tokenMetadata.windowsDpapiProtected !== true) {
      await this.telegramCredentialStore.deleteSecret("runtime", "telegram-bot-token");
      throw new Error("Telegram bot token could not be protected by Windows secure storage");
    }
    const chatMetadata = await this.telegramCredentialStore.setSecret(
      "runtime",
      "telegram-chat-id",
      cleanChatId,
    );
    if (process.platform === "win32" && chatMetadata.windowsDpapiProtected !== true) {
      await this.telegramCredentialStore.deleteSecret("runtime", "telegram-bot-token");
      await this.telegramCredentialStore.deleteSecret("runtime", "telegram-chat-id");
      throw new Error("Telegram chat ID could not be protected by Windows secure storage");
    }
    this.updateSettings({
      telegramEnabled: true,
      telegramChatId: null,
    });
    return this.getTelegramStatus();
  }

  public async disconnectTelegram(): Promise<void> {
    if (this.telegramCredentialStore) {
      await this.telegramCredentialStore.deleteSecret("runtime", "telegram-bot-token");
      await this.telegramCredentialStore.deleteSecret("runtime", "telegram-chat-id");
    }
    this.updateSettings({
      telegramEnabled: false,
      telegramChatId: null,
    });
  }

  public async notify(event: NotificationEvent): Promise<NotificationDeliveryRecord[]> {
    const settings = this.getSettings();
    const results: NotificationDeliveryRecord[] = [];

    if (!settings.enabledEvents.includes(event.type) && event.type !== "test_notification") {
      return results;
    }

    const cleanTitle = sanitizeUntrustedOutput(event.title, 200).text;
    const cleanBody = sanitizeUntrustedOutput(event.body, 1_500).text;

    if (settings.desktopEnabled) {
      results.push(
        await this.deliverToChannel("desktop", event, async () => {
          const outcome = await this.desktopNotifier.deliver({
            title: cleanTitle,
            body: cleanBody,
          });
          return outcome;
        }),
      );
    }

    if (settings.soundEnabled && settings.soundVolume > 0) {
      results.push(
        await this.deliverToChannel("sound", event, async () =>
          this.soundPlayer.play({
            volume: settings.soundVolume / 100,
            eventType: event.type,
          }),
        ),
      );
    }

    if (settings.telegramEnabled) {
      const credentials = await this.getTelegramCredentials();
      const botToken = credentials.botToken;
      const chatId = credentials.chatId;
      results.push(
        await this.deliverToChannel("telegram", event, async () => {
          if (!botToken) {
            return {
              ok: false,
              error: "Telegram bot token is not configured (RELAY_TELEGRAM_BOT_TOKEN)",
            };
          }
          if (!chatId) {
            return { ok: false, error: "Telegram chat ID is not configured" };
          }
          return this.telegramSender.send({
            botToken,
            chatId,
            text: `PROJECT RELAY BOT\n\n${cleanTitle}\n\n${cleanBody}`,
          });
        }),
      );
    }

    return results;
  }

  public async sendTestNotification(): Promise<NotificationDeliveryRecord[]> {
    const event: NotificationEvent = {
      eventKey: `test:${Date.now()}:${crypto.randomUUID()}`,
      type: "test_notification",
      title: "PROJECT RELAY — TEST NOTIFICATION",
      body: "This is a test notification from AUTONOMOUS-PROJECT-RELAY.",
    };
    return this.notify(event);
  }

  public listDeliveries(limit = 100): NotificationDeliveryRecord[] {
    const rows = this.runtime.database.db
      .prepare("SELECT * FROM notification_deliveries ORDER BY created_at DESC LIMIT ?")
      .all(Math.max(1, Math.min(limit, 1000))) as unknown as Array<{
      id: string;
      event_key: string;
      channel: NotificationChannel;
      event_type: NotificationEventType;
      project_id: string | null;
      task_id: string | null;
      status: NotificationDeliveryRecord["status"];
      attempts: number;
      last_error: string | null;
      created_at: string;
      updated_at: string;
    }>;
    return rows.map((row) => ({
      id: row.id,
      eventKey: row.event_key,
      channel: row.channel,
      eventType: row.event_type,
      projectId: row.project_id,
      taskId: row.task_id,
      status: row.status,
      attempts: Number(row.attempts),
      lastError: row.last_error,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  /** Idempotently retries failed (never delivered) notifications. */
  public async retryFailedDeliveries(): Promise<number> {
    const rows = this.runtime.database.db
      .prepare(
        "SELECT * FROM notification_deliveries WHERE status IN ('failed', 'pending') AND attempts < ? ORDER BY created_at ASC",
      )
      .all(MAX_RETRY_ATTEMPTS) as unknown as Array<{
      id: string;
      event_key: string;
      channel: NotificationChannel;
      event_type: NotificationEventType;
      project_id: string | null;
      task_id: string | null;
      payload_json: string;
    }>;

    let retried = 0;
    for (const row of rows) {
      const payload = JSON.parse(row.payload_json) as { title: string; body: string };
      retried++;
      await this.deliverToChannel(
        row.channel,
        {
          eventKey: row.event_key,
          type: row.event_type,
          title: payload.title,
          body: payload.body,
          ...(row.project_id ? { projectId: row.project_id } : {}),
          ...(row.task_id ? { taskId: row.task_id } : {}),
        },
        async () => this.dispatchChannel(row.channel, payload.title, payload.body),
        true,
      );
    }
    return retried;
  }

  /**
   * Subscribes to runtime events and emits notifications with stable event keys.
   * A failed task never produces a success notification.
   */
  public attachToRuntime(): () => void {
    if (this.unsubscribe) {
      return this.unsubscribe;
    }
    const unsubscribe = this.runtime.events.subscribe((event: RuntimeEvent) => {
      void this.handleRuntimeEvent(event);
    });
    this.unsubscribe = unsubscribe;
    return unsubscribe;
  }

  public detachFromRuntime(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  private async handleRuntimeEvent(event: RuntimeEvent): Promise<void> {
    try {
      if (event.type === "task.completed" && event.taskId) {
        const task = this.runtime.engine.getTask(event.taskId);
        const evidence = this.runtime.engine.getLatestEvidence(event.taskId);
        await this.notify({
          eventKey: `task:${event.taskId}:completed`,
          type: "task_completed",
          title: "SUCCESS — TASK COMPLETED",
          body: `Task: ${task?.title ?? event.taskId}\nStatus: COMPLETED\nEvidence: ${evidence?.contentHash ?? "none"}`,
          taskId: event.taskId,
          ...(task ? { projectId: task.projectId } : {}),
        });
        return;
      }

      if (event.type === "task.failed" && event.taskId) {
        const task = this.runtime.engine.getTask(event.taskId);
        const attempt = task?.attemptCount ?? 0;
        const kind = task?.result?.failure?.kind ?? "implementation_failure";
        await this.notify({
          eventKey: `task:${event.taskId}:failed:attempt:${attempt}`,
          type: kind === "timeout" ? "task_timeout" : "task_failed",
          title: kind === "agent_crash" ? "FAILURE — AGENT CRASH" : "FAILURE — TASK FAILED",
          body: `Task: ${task?.title ?? event.taskId}\nFailure category: ${kind}\nDetail: ${event.details ?? "unknown"}`,
          taskId: event.taskId,
          ...(task ? { projectId: task.projectId } : {}),
        });
        return;
      }

      if (event.type === "task.timeout" && event.taskId) {
        const task = this.runtime.engine.getTask(event.taskId);
        await this.notify({
          eventKey: `task:${event.taskId}:timeout`,
          type: "task_timeout",
          title: "FAILURE — EXECUTION TIMEOUT",
          body: `Task: ${task?.title ?? event.taskId}\nDetail: ${event.details ?? "timed out"}`,
          taskId: event.taskId,
          ...(task ? { projectId: task.projectId } : {}),
        });
        return;
      }

      if (event.type === "task.approval_required" && event.taskId) {
        const task = this.runtime.engine.getTask(event.taskId);
        await this.notify({
          eventKey: `approval:${event.taskId}`,
          type: "approval_required",
          title: "APPROVAL REQUIRED",
          body: `Task: ${task?.title ?? event.taskId}\nRisk: ${task?.riskLevel ?? "unknown"}\nAction: open Relay Approval Center`,
          taskId: event.taskId,
          ...(task ? { projectId: task.projectId } : {}),
        });
        return;
      }

      if (event.type === "task_escalated" && event.taskId) {
        const task = this.runtime.engine.getTask(event.taskId);
        await this.notify({
          eventKey: `task:${event.taskId}:escalated`,
          type: "task_failed",
          title: "ESCALATION — HUMAN INTERVENTION REQUIRED",
          body: `Task: ${task?.title ?? event.taskId}\nDetail: ${event.details ?? "retry cap reached"}`,
          taskId: event.taskId,
          ...(task ? { projectId: task.projectId } : {}),
        });
      }
    } catch {
      // Notification errors must never crash the runtime event loop.
    }
  }

  private dispatchChannel(
    channel: NotificationChannel,
    title: string,
    body: string,
  ): Promise<TransportOutcome> {
    if (channel === "desktop") {
      return this.desktopNotifier.deliver({ title, body });
    }
    if (channel === "sound") {
      const volume = this.getSettings().soundVolume;
      return this.soundPlayer.play({ volume, eventType: "test_notification" });
    }
    const botToken = this.getBotToken();
    const chatId = this.getSettings().telegramChatId ?? this.getBotTokenChatFallback();
    if (!botToken || !chatId) {
      return Promise.resolve({ ok: false, error: "Telegram is not configured" });
    }
    return this.telegramSender.send({
      botToken,
      chatId,
      text: `PROJECT RELAY BOT\n\n${title}\n\n${body}`,
    });
  }

  private getBotTokenChatFallback(): string | undefined {
    return process.env.RELAY_TELEGRAM_CHAT_ID?.trim() || undefined;
  }

  private async deliverToChannel(
    channel: NotificationChannel,
    event: NotificationEvent,
    deliver: () => Promise<TransportOutcome>,
    isRetry = false,
  ): Promise<NotificationDeliveryRecord> {
    const existing = this.runtime.database.db
      .prepare("SELECT * FROM notification_deliveries WHERE event_key = ? AND channel = ?")
      .get(event.eventKey, channel) as
      | {
          id: string;
          event_key: string;
          channel: NotificationChannel;
          event_type: NotificationEventType;
          project_id: string | null;
          task_id: string | null;
          status: NotificationDeliveryRecord["status"];
          attempts: number;
          last_error: string | null;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    if (existing?.status === "delivered") {
      return this.mapDeliveryRow(existing);
    }

    const outcome = await deliver();
    const timestamp = nowIso();
    const status: NotificationDeliveryRecord["status"] = outcome.ok ? "delivered" : "failed";
    const safeError = outcome.error ? sanitizeUntrustedOutput(outcome.error, 256).text : null;

    if (existing) {
      const attempts = Number(existing.attempts) + (isRetry ? 1 : 0);
      this.runtime.database.db
        .prepare(
          `UPDATE notification_deliveries
           SET status = ?, attempts = ?, last_error = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(status, attempts, safeError, timestamp, existing.id);
      const updated = this.runtime.database.db
        .prepare("SELECT * FROM notification_deliveries WHERE id = ?")
        .get(existing.id) as typeof existing;
      return this.mapDeliveryRow(updated);
    }

    const id = `notif_${crypto.randomUUID().replace(/-/g, "")}`;
    this.runtime.database.db
      .prepare(
        `INSERT INTO notification_deliveries
          (id, event_key, channel, event_type, project_id, task_id, status, attempts, payload_json, last_error, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      )
      .run(
        id,
        event.eventKey,
        channel,
        event.type,
        event.projectId ?? null,
        event.taskId ?? null,
        status,
        JSON.stringify({ title: event.title, body: event.body }),
        safeError,
        timestamp,
        timestamp,
      );

    return {
      id,
      eventKey: event.eventKey,
      channel,
      eventType: event.type,
      projectId: event.projectId ?? null,
      taskId: event.taskId ?? null,
      status,
      attempts: 1,
      lastError: safeError,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
  }

  private mapDeliveryRow(row: {
    id: string;
    event_key: string;
    channel: NotificationChannel;
    event_type: NotificationEventType;
    project_id: string | null;
    task_id: string | null;
    status: NotificationDeliveryRecord["status"];
    attempts: number;
    last_error: string | null;
    created_at: string;
    updated_at: string;
  }): NotificationDeliveryRecord {
    return {
      id: row.id,
      eventKey: row.event_key,
      channel: row.channel,
      eventType: row.event_type,
      projectId: row.project_id,
      taskId: row.task_id,
      status: row.status,
      attempts: Number(row.attempts),
      lastError: row.last_error,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
