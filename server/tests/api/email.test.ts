import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { env } from '../../src/config/env';
import { asCompany, db as prisma, demoCompanyId } from '../helpers/db';
import { testOutbox } from '../../src/modules/email/email.transport';
import { notifyUser } from '../../src/modules/notifications/notifications.service';
import { decryptSecret } from '../../src/utils/secrets';
import { ACCOUNTS, app, login, type LoginResult } from '../helpers/testApp';

const bearer = (session: LoginResult) => ({ Authorization: `Bearer ${session.accessToken}` });

/** An account no other test signs in with, so changing its password is safe. */
const RESET_ACCOUNT = 'meera@superlink.local';

const smtpConfig = {
  provider: 'SMTP',
  fromName: 'Superlink HR',
  fromEmail: 'hr@superlink.test',
  replyTo: 'people@superlink.test',
  smtpHost: 'smtp.superlink.test',
  smtpPort: 587,
  smtpSecure: false,
  smtpUser: 'mailer',
  smtpPassword: 'smtp-secret-123',
  notifyOnAlerts: true,
};

describe('/api/v1/email and password reset', () => {
  let hrAdmin: LoginResult;
  let employee: LoginResult;

  beforeAll(async () => {
    [hrAdmin, employee] = await Promise.all([login(ACCOUNTS.hrAdmin), login(ACCOUNTS.employee)]);
  });

  afterAll(async () => {
    // Leave email off so later test files do not queue emails.
    await prisma.emailConfig.deleteMany();
  });

  it('restricts email administration to settings managers', async () => {
    await request(app).get('/api/v1/email/config').expect(401);
    await request(app).get('/api/v1/email/config').set(bearer(employee)).expect(403);
    await request(app).put('/api/v1/email/config').set(bearer(employee)).send(smtpConfig).expect(403);

    const config = await request(app).get('/api/v1/email/config').set(bearer(hrAdmin)).expect(200);
    expect(config.body.data.provider).toBe('DISABLED');
    expect(config.body.data.isReady).toBe(false);
  });

  it('turns self-service reset off while email is disabled', async () => {
    const available = await request(app).get('/api/v1/auth/password-reset/available').expect(200);
    expect(available.body.data.enabled).toBe(false);

    await request(app).post('/api/v1/auth/forgot-password').send({ email: RESET_ACCOUNT }).expect(422);
  });

  it('validates each provider and never returns stored secrets', async () => {
    await request(app)
      .put('/api/v1/email/config')
      .set(bearer(hrAdmin))
      .send({ ...smtpConfig, smtpHost: '' })
      .expect(400);

    await request(app)
      .put('/api/v1/email/config')
      .set(bearer(hrAdmin))
      .send({ provider: 'BREVO', fromName: 'HR', fromEmail: 'hr@superlink.test' })
      .expect(422);

    const saved = await request(app).put('/api/v1/email/config').set(bearer(hrAdmin)).send(smtpConfig).expect(200);
    expect(saved.body.data).toMatchObject({ provider: 'SMTP', hasSmtpPassword: true, isReady: true, smtpUser: 'mailer' });
    expect(JSON.stringify(saved.body.data)).not.toContain('smtp-secret-123');

    const stored = await prisma.emailConfig.findFirstOrThrow();
    expect(stored.smtpPasswordEnc).not.toContain('smtp-secret-123');
    expect(decryptSecret(stored.smtpPasswordEnc)).toBe('smtp-secret-123');

    // Saving again without a password keeps the stored one.
    const { smtpPassword: _omit, ...withoutPassword } = smtpConfig;
    await request(app).put('/api/v1/email/config').set(bearer(hrAdmin)).send(withoutPassword).expect(200);
    const kept = await prisma.emailConfig.findFirstOrThrow();
    expect(decryptSecret(kept.smtpPasswordEnc)).toBe('smtp-secret-123');
  });

  it('sends a test email and records it in the delivery log', async () => {
    const before = testOutbox.length;
    const sent = await request(app)
      .post('/api/v1/email/test')
      .set(bearer(hrAdmin))
      .send({ to: 'admin@superlink.test' })
      .expect(200);

    expect(sent.body.data.sent).toBe(true);
    expect(testOutbox.length).toBe(before + 1);
    const message = testOutbox[testOutbox.length - 1];
    expect(message?.to.email).toBe('admin@superlink.test');
    expect(message?.provider).toBe('SMTP');

    const logs = await request(app).get('/api/v1/email/logs?limit=5').set(bearer(hrAdmin)).expect(200);
    const latest = logs.body.data[0] as { category: string; status: string; htmlBody?: string; canRetry: boolean; id: string };
    expect(latest.category).toBe('TEST');
    expect(latest.status).toBe('SENT');
    expect(latest).not.toHaveProperty('htmlBody');
    expect(latest.canRetry).toBe(false);

    await request(app).post(`/api/v1/email/logs/${latest.id}/retry`).set(bearer(hrAdmin)).expect(409);
  });

  it('emails in-app notifications when alerts are on', async () => {
    const before = testOutbox.length;
    // Services always run inside a signed-in request's company; do the same here.
    await asCompany(await demoCompanyId(), () =>
      notifyUser({
        userId: employee.userId,
        title: 'Your leave was approved',
        message: 'Casual leave on 4 Dec has been approved.',
        link: '/leaves/my',
      }),
    );

    expect(testOutbox.length).toBe(before + 1);
    const message = testOutbox[testOutbox.length - 1];
    expect(message?.to.email).toBe(ACCOUNTS.employee.email);
    expect(message?.subject).toBe('Your leave was approved');
    expect(message?.html).toContain(`${env.APP_PUBLIC_URL}/leaves/my`);
    expect(message?.text).toContain('Casual leave on 4 Dec has been approved.');

    // Bodies are not kept once delivered.
    const row = await prisma.emailLog.findFirstOrThrow({ where: { category: 'NOTIFICATION' }, orderBy: { createdAt: 'desc' } });
    expect(row.status).toBe('SENT');
    expect(row.htmlBody).toBeNull();
  });

  it('resets a password from an emailed link exactly once', async () => {
    const available = await request(app).get('/api/v1/auth/password-reset/available').expect(200);
    expect(available.body.data.enabled).toBe(true);

    // Unknown addresses get the same answer and no email.
    const before = testOutbox.length;
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'nobody@superlink.local' }).expect(200);
    expect(testOutbox.length).toBe(before);

    await request(app).post('/api/v1/auth/forgot-password').send({ email: RESET_ACCOUNT }).expect(200);
    const resetMail = testOutbox[testOutbox.length - 1];
    expect(resetMail?.to.email).toBe(RESET_ACCOUNT);
    const token = /reset-password\?token=([A-Za-z0-9_-]+)/.exec(resetMail?.text ?? '')?.[1];
    expect(token).toBeTruthy();

    // Only a hash of the token is stored.
    const stored = await prisma.passwordResetToken.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
    expect(stored.tokenHash).not.toBe(token);

    await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, newPassword: 'NewPass@2026', confirmPassword: 'Different@2026' })
      .expect(400);

    await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, newPassword: 'NewPass@2026', confirmPassword: 'NewPass@2026' })
      .expect(200);

    const changedMail = testOutbox[testOutbox.length - 1];
    expect(changedMail?.subject).toBe('Your password was changed');

    await request(app).post('/api/v1/auth/login').send({ email: RESET_ACCOUNT, password: env.SEED_DEFAULT_PASSWORD }).expect(401);
    await login({ email: RESET_ACCOUNT, password: 'NewPass@2026' });

    // The link cannot be used twice, and made-up tokens are rejected.
    await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, newPassword: 'Another@2026', confirmPassword: 'Another@2026' })
      .expect(422);
    await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: 'x'.repeat(43), newPassword: 'Another@2026', confirmPassword: 'Another@2026' })
      .expect(422);
  });

  it('rejects expired reset links', async () => {
    await request(app).post('/api/v1/auth/forgot-password').send({ email: RESET_ACCOUNT }).expect(200);
    const token = /reset-password\?token=([A-Za-z0-9_-]+)/.exec(testOutbox[testOutbox.length - 1]?.text ?? '')?.[1];
    await prisma.passwordResetToken.updateMany({ where: { usedAt: null }, data: { expiresAt: new Date(Date.now() - 1000) } });

    await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, newPassword: 'Expired@2026', confirmPassword: 'Expired@2026' })
      .expect(422);
  });
});
