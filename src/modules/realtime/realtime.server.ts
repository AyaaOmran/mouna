import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost } from '@nestjs/core';
import type { Server as HttpServer } from 'node:http';
import { Server, type Namespace } from 'socket.io';
import { AuthService, type RealtimeSession } from '../identity/auth/auth.service.js';

type SocketEvents = Record<string, (...args: never[]) => void>;
type NoEvents = Record<never, never>;

@Injectable()
export class RealtimeServer implements OnModuleDestroy {
  private readonly logger = new Logger(RealtimeServer.name);
  private server?: Server;

  constructor(
    private readonly httpAdapterHost: HttpAdapterHost,
    private readonly config: ConfigService,
    private readonly auth: AuthService,
  ) {}

  namespace<Incoming extends SocketEvents, Outgoing extends SocketEvents>(name: string) {
    const server = this.server ?? this.attach();
    if (!server) return;

    const namespace = server.of(name) as Namespace<Incoming, Outgoing, NoEvents, RealtimeSession>;
    namespace.use(async (socket, next) => {
      const token: unknown = socket.handshake.auth?.token;
      if (typeof token === 'string' && token.length > 0) {
        try {
          const session = await this.auth.authenticateRealtimeSession(token);
          if (session) {
            socket.data = session;
            return next();
          }
        } catch {
          this.logger.warn('Realtime session authentication failed');
        }
      }
      return next(this.unauthorized());
    });
    namespace.on('connection', (socket) => {
      const expiry = setTimeout(
        () => socket.disconnect(),
        Math.min(socket.data.expiresAt - Date.now(), 2147483647),
      ).unref();
      socket.once('disconnect', () => clearTimeout(expiry));
    });
    return namespace;
  }

  publicNamespace<Incoming extends SocketEvents, Outgoing extends SocketEvents>(name: string) {
    const server = this.server ?? this.attach();
    return server?.of(name) as Namespace<Incoming, Outgoing, NoEvents> | undefined;
  }

  private attach(): Server | undefined {
    const httpAdapter = this.httpAdapterHost.httpAdapter;
    if (!httpAdapter) return;

    const origins = this.config.get<string>('CORS_ORIGIN')?.split(',').map((origin) => origin.trim()) ?? [];
    const server = new Server(httpAdapter.getHttpServer() as HttpServer, {
      serveClient: false,
      cors: { origin: origins, credentials: true },
      allowRequest: ({ headers }, callback) => {
        callback(null, !headers.origin || origins.includes(headers.origin));
      },
      maxHttpBufferSize: 8192,
    });
    server.use((_socket, next) => next(this.unauthorized()));
    this.server = server;
    return server;
  }

  onModuleDestroy(): void {
    // Nest owns the HTTP server. Closing Engine.IO disconnects every namespace.
    this.server?.engine.close();
    this.server = undefined;
  }

  private unauthorized(): Error {
    return Object.assign(new Error('تسجيل الدخول مطلوب'), { data: { code: 'UNAUTHORIZED' } });
  }
}
