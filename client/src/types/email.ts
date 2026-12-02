export type EmailProvider = 'DISABLED' | 'SMTP' | 'BREVO';
export type EmailStatus = 'QUEUED' | 'SENT' | 'FAILED';

/** GET /email/config. Secrets are never returned, only whether one is stored. */
export interface EmailConfig {
  provider: EmailProvider;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  hasSmtpPassword: boolean;
  hasBrevoApiKey: boolean;
  brevoApiKeyHint: string | null;
  secretsUnreadable: boolean;
  notifyOnAlerts: boolean;
  isReady: boolean;
  updatedAt: string | null;
}

export interface EmailConfigPayload {
  provider: EmailProvider;
  fromName: string;
  fromEmail: string;
  replyTo?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpSecure?: boolean;
  smtpUser?: string;
  /** Leave out to keep the stored password. */
  smtpPassword?: string;
  /** Leave out to keep the stored key. */
  brevoApiKey?: string;
  notifyOnAlerts: boolean;
}

export interface EmailLogEntry {
  id: string;
  toEmail: string;
  toName: string | null;
  subject: string;
  category: string;
  status: EmailStatus;
  provider: EmailProvider;
  attempts: number;
  error: string | null;
  createdAt: string;
  sentAt: string | null;
  canRetry: boolean;
}
