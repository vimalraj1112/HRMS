import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware';
import { authRateLimiter } from '../../middleware/rateLimit.middleware';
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

authRouter.post('/login', authRateLimiter, validate({ body: loginSchema }), loginController);
authRouter.post('/refresh', authRateLimiter, refreshController);
authRouter.post('/logout', authenticate, logoutController);
authRouter.post('/logout-all', authenticate, logoutAllController);
authRouter.get('/me', authenticate, meController);
authRouter.get('/password-reset/available', passwordResetAvailableController);
authRouter.post('/forgot-password', authRateLimiter, validate({ body: forgotPasswordSchema }), forgotPasswordController);
authRouter.post('/reset-password', authRateLimiter, validate({ body: resetPasswordSchema }), resetPasswordController);
authRouter.post('/change-password', authenticate, validate({ body: changePasswordSchema }), changePasswordController);
