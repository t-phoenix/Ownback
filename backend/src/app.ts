import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { authRoutes } from './routes/auth.js';
import { meRulesHomeRoutes } from './routes/me-rules-home.js';
import { depositRoutes } from './routes/deposits.js';
import { purchaseRoutes } from './routes/purchases.js';
import { jarsBuysRoutes } from './routes/jars-buys.js';
import { sellsRoutes } from './routes/sells.js';
import { walletRoutes } from './routes/wallet.js';
import { activityRoutes } from './routes/activity.js';
import { jobRoutes } from './routes/jobs.js';
import { assetRoutes } from './routes/assets.js';
import { marketRoutes } from './routes/markets.js';
import { exchangeRoutes } from './routes/exchanges.js';
import { loanRoutes } from './routes/loans.js';
import { statusRoutes } from './routes/status.js';
import { rewardRoutes } from './routes/rewards.js';
import { rewardAdminRoutes } from './routes/rewards-admin.js';
import { gmailRoutes } from './routes/gmail.js';
import { aiRoutes } from './routes/ai.js';
import { mockChain } from './lib/env.js';
import { markActive } from './lib/activity.js';
import { jsonError } from './lib/http.js';

export function createApp() {
  const app = new Hono().basePath('/api');

  app.use(
    '*',
    cors({
      origin: process.env.CORS_ORIGIN?.split(',') ?? ['http://localhost:3000', 'http://127.0.0.1:3000'],
      credentials: true,
    }),
  );
  // Health pings (GitHub keep-awake) must not count as activity, or the DB never sleeps.
  app.use('*', async (c, next) => {
    if (!c.req.path.endsWith('/health')) markActive();
    await next();
  });
  // Routes without their own try/catch (e.g. seed nonce) used to return a bare text 500.
  app.onError((err, c) => jsonError(c, err));

  // commit lets anyone spot a stale deploy (Render sets RENDER_GIT_COMMIT).
  app.get('/health', (c) =>
    c.json({ ok: true, commit: (process.env.RENDER_GIT_COMMIT ?? 'dev').slice(0, 7), mockChain: mockChain() }),
  );

  app.route('/', statusRoutes);
  app.route('/', authRoutes);
  app.route('/', meRulesHomeRoutes);
  app.route('/', depositRoutes);
  app.route('/', purchaseRoutes);
  app.route('/', jarsBuysRoutes);
  app.route('/', sellsRoutes);
  app.route('/', walletRoutes);
  app.route('/', activityRoutes);
  app.route('/', gmailRoutes);
  app.route('/', aiRoutes);
  app.route('/', jobRoutes);
  app.route('/', assetRoutes);
  app.route('/', marketRoutes);
  app.route('/', exchangeRoutes);
  app.route('/', loanRoutes);
  app.route('/', rewardRoutes);
  app.route('/', rewardAdminRoutes);

  return app;
}
