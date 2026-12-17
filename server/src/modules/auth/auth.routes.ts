import { Router } from 'express';
import { authenticateAccount, systemContext } from '../../middleware/auth.middleware';
import { authRateLimiter, refreshRateLimiter } from '../../middleware/rateLimit.middleware';
import { validate } from '../../middleware/validate.middleware';
import {
  changePasswordController,
  forgotPasswordController,
  loginController,
  logoutAllController,
  logoutController,
  meController,
  passwordResetAvailableController,
  refreshController,
  resetPasswordController,
} from './auth.controller';
import { changePasswordSchema, forgotPasswordSchema, loginSchema, resetPasswordSchema } from './auth.validator';

export const authRouter = Router();

// Signing in happens before anyone's company is known; the service finds the
// company from the account itself. Signed-in routes switch to that company.
authRouter.use(systemContext);

authRouter.post('/login', authRateLimiter, validate({ body: loginSchema }), loginController);
authRouter.post('/refresh', refreshRateLimiter, refreshController);
authRouter.post('/logout', authenticateAccount, logoutController);
authRouter.post('/logout-all', authenticateAccount, logoutAllController);
authRouter.get('/me', authenticateAccount, meController);
authRouter.get('/password-reset/available', passwordResetAvailableController);
authRouter.post('/forgot-password', authRateLimiter, validate({ body: forgotPasswordSchema }), forgotPasswordController);
authRouter.post('/reset-password', authRateLimiter, validate({ body: resetPasswordSchema }), resetPasswordController);
authRouter.post('/change-password', authenticateAccount, validate({ body: changePasswordSchema }), changePasswordController);
