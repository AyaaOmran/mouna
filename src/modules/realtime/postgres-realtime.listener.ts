import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Client, escapeIdentifier } from 'pg';
import { DataSource } from 'typeorm';

const RETRY_DELAY_MS = 3000;

@Injectable()
export class PostgresRealtimeListener implements OnModuleDestroy {
  private readonly logger = new Logger(PostgresRealtimeListener.name);
  private client?: Client;
  private retry?: NodeJS.Timeout;
  private stopped = false;

  constructor(private readonly dataSource: DataSource) {}

  async start(channel: string, onChange: (payload: string) => void, onReady: () => void): Promise<void> {
    if (this.stopped || this.client) return;

    const options = this.dataSource.options;
    if (options.type !== 'postgres') {
      this.logger.error('Realtime events require PostgreSQL');
      return;
    }

    const client = new Client({
      host: options.host,
      port: options.port,
      user: options.username,
      password: options.password,
      database: options.database,
      ssl: typeof options.ssl === 'object'
        ? { ca: options.ssl.ca, rejectUnauthorized: options.ssl.rejectUnauthorized }
        : options.ssl,
      connectionTimeoutMillis: options.connectTimeoutMS,
      keepAlive: true,
    });
    this.client = client;

    const reconnect = () => {
      if (this.client !== client || this.stopped) return;
      this.client = undefined;
      void this.closeClient(client);
      this.logger.warn(`PostgreSQL listener for ${channel} disconnected. Retrying.`);
      this.retry = setTimeout(() => {
        this.retry = undefined;
        void this.start(channel, onChange, onReady);
      }, RETRY_DELAY_MS).unref();
    };

    client.on('error', reconnect);
    client.on('end', reconnect);
    client.on('notification', (message) => {
      if (this.client === client && message.channel === channel && message.payload) {
        onChange(message.payload);
      }
    });

    try {
      await client.connect();
      await client.query(`LISTEN ${escapeIdentifier(channel)}`);
      if (this.client === client) onReady();
    } catch {
      reconnect();
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.retry);
    const client = this.client;
    this.client = undefined;
    if (client) await this.closeClient(client);
  }

  private async closeClient(client: Client): Promise<void> {
    try {
      await client.end();
    } catch {
      this.logger.warn('Could not close the PostgreSQL realtime listener cleanly');
    }
  }
}
