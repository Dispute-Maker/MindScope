import serverless from 'serverless-http';
import { createApp } from '../../server.ts';
import {
  normalizeNetlifyEvent,
  type NetlifyFunctionEvent,
} from '../../src/server/netlifyUrl.ts';

interface NetlifyFunctionContext {
  callbackWaitsForEmptyEventLoop?: boolean;
  [key: string]: unknown;
}

type ServerlessHandler = ReturnType<typeof serverless>;

let handlerPromise: Promise<ServerlessHandler> | null = null;

async function getHandler(): Promise<ServerlessHandler> {
  if (!handlerPromise) {
    handlerPromise = createApp({ serveFrontend: false })
      .then((app) =>
        serverless(app, {
          provider: 'aws',
          binary: ['audio/*', 'audio/wav', 'image/*', 'application/octet-stream'],
        })
      )
      .catch((error: unknown) => {
        handlerPromise = null;
        throw error;
      });
  }
  return handlerPromise;
}

export async function handler(
  event: NetlifyFunctionEvent,
  context: NetlifyFunctionContext = {}
): Promise<Record<string, unknown>> {
  // Reuse pooled MongoDB connections across warm invocations instead of waiting
  // for idle keep-alive sockets before returning the HTTP response.
  context.callbackWaitsForEmptyEventLoop = false;

  const normalizedEvent = normalizeNetlifyEvent(event);
  const serverlessHandler = await getHandler();
  return (await serverlessHandler(normalizedEvent, context)) as Record<string, unknown>;
}
