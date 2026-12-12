import { afterEach, describe, expect, it, vi } from 'vitest';
import { jupiterBuildSwap, scrubWhy } from '../src/lib/jupiter-price.js';

const call = () => jupiterBuildSwap({ quoteResponse: {}, userPublicKey: 'u', payer: 'p' });
const reply = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

describe('jupiterBuildSwap keeps Jupiter\'s reason', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('200 with an error and no tx (relay has no SOL)', async () => {
    reply(200, { errorCode: 'TRANSACTION_ERROR', error: 'This account may not be used to pay transaction fees' });
    expect(await call()).toEqual({ why: 'TRANSACTION_ERROR:This account may not be used to pay transaction fees' });
  });

  it('simulation error', async () => {
    reply(200, { swapTransaction: 'AAA', simulationError: { errorCode: 'INSUFFICIENT_FUNDS', error: 'x' } });
    expect(await call()).toEqual({ why: 'sim:INSUFFICIENT_FUNDS' });
  });

  it('http error and success', async () => {
    reply(500, {});
    expect(await call()).toEqual({ why: 'http_500' });
    reply(200, { swapTransaction: 'AAA' });
    expect(await call()).toEqual({ b64: 'AAA' });
  });

  it('scrubs addresses', () => {
    expect(scrubWhy('owner 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU has no funds')).toBe('owner … has no funds');
  });
});
