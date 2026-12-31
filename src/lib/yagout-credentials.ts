import { requestYagoutToken, YagoutApiError, type YagoutCredentials } from '@/lib/yagout-api';

export type YagoutCheck = { label: string; status: 'pass' | 'warn' | 'fail'; detail: string };

/** Checks the keys by requesting an access token, which moves no money and opens no session. */
export async function checkYagoutCredentials(credentials: YagoutCredentials): Promise<YagoutCheck> {
  const label = 'Credentials';
  try {
    await requestYagoutToken(credentials);
    return { label, status: 'pass', detail: 'YagoutPay accepted these keys.' };
  } catch (error) {
    // Only an outright refusal is the keys' fault; an outage says nothing about them.
    const refused = error instanceof YagoutApiError && [400, 401, 403].includes(error.httpStatus);
    const detail = (error as Error).message;
    return refused
      ? { label, status: 'fail', detail: `YagoutPay refused these keys: ${detail}` }
      : { label, status: 'warn', detail: `Could not confirm the keys with YagoutPay: ${detail}` };
  }
}
