import type { Request, Response } from 'express';
import { createApp } from '../server.ts';
import { normalizeVercelApiUrl } from '../src/server/vercelUrl.ts';

let appPromise: ReturnType<typeof createApp> | null = null;

export default async function handler(req: Request, res: Response): Promise<void> {
  normalizeVercelApiUrl(req);
  if (!appPromise) {
    appPromise = createApp({ serveFrontend: false }).catch((error: unknown) => {
      appPromise = null;
      throw error;
    });
  }
  const app = await appPromise;
  app(req, res);
}
