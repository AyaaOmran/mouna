import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  IsString,
  Length,
  Matches,
  ValidateIf,
  validateSync,
} from 'class-validator';
import { RealtimeServer } from '../modules/realtime/realtime.server.js';
import { resolveChatbotIp } from './chatbot-ip.js';
import {
  ChatbotLimits,
  type ChatbotRemaining,
} from './chatbot-limits.service.js';
import { ChatbotRequestError, ChatbotService } from './chatbot.service.js';

class ChatbotMessageDto {
  @IsString()
  @Length(1, 1000)
  @Matches(/\S/u)
  message!: string;

  @ValidateIf((_payload: unknown, value: unknown) => value !== undefined)
  @IsString()
  @Length(32, 32)
  @Matches(/^[a-f0-9]+$/)
  conversationId?: string;
}

const ERROR_MESSAGES = {
  INVALID_MESSAGE:
    'أرسل رسالة من حرف واحد إلى 1000 حرف، وتحقّق من معرّف المحادثة إن وجد.',
  RESPONSE_IN_PROGRESS: 'يرجى الانتظار حتى يكتمل الردّ الحالي.',
  RATE_LIMITED_MINUTE: 'بلغت حدّ الرسائل لهذه الدقيقة. يرجى الانتظار قليلاً.',
  RATE_LIMITED_DAY: 'بلغت حدّ الرسائل اليومي. يمكنك العودة بعد تجديد الحدّ.',
  FLOOD_LIMITED: 'وصلت أحداث كثيرة خلال وقت قصير. يرجى المحاولة بعد قليل.',
  BUSY: 'المحادثة مشغولة الآن. يرجى المحاولة بعد قليل.',
  TOO_MANY_CONNECTIONS:
    'هناك اتصالات كثيرة من شبكتك. أغلق إحدى النوافذ وحاول مجدداً.',
  CHATBOT_DISABLED: 'المحادثة غير متاحة حالياً. يرجى المحاولة لاحقاً.',
  EMPTY_RESPONSE: 'لم يصل ردّ. جرّب إعادة إرسال سؤالك.',
  INTERNAL: 'تعذّر إكمال الردّ. يرجى المحاولة مرة أخرى.',
} satisfies Record<string, string>;

type ErrorCode = keyof typeof ERROR_MESSAGES;
type ClientEvents = { 'chat:send': (payload: unknown) => void };
type ServerEvents = {
  'chat:start': (payload: { conversationId: string }) => void;
  'chat:token': (payload: { token: string }) => void;
  'chat:done': (payload: {
    conversationId: string;
    remaining: ChatbotRemaining;
  }) => void;
  'chat:error': (payload: {
    code: ErrorCode;
    message: string;
    retryAfterSeconds?: number;
  }) => void;
};

@Injectable()
export class ChatbotGateway implements OnApplicationBootstrap {
  constructor(
    private readonly realtime: RealtimeServer,
    private readonly chatbot: ChatbotService,
    private readonly limits: ChatbotLimits,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    const chat = this.realtime.publicNamespace<ClientEvents, ServerEvents>(
      '/chat',
    );
    chat?.on('connection', (socket) => {
      let active: AbortController | undefined;
      const sendError = (code: ErrorCode, retryAfterSeconds?: number) => {
        socket.emit('chat:error', {
          code,
          message: ERROR_MESSAGES[code],
          ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
        });
      };
      const ipHash = this.limits.hashIp(
        resolveChatbotIp(
          socket.handshake.address,
          socket.handshake.headers['x-forwarded-for'],
          this.config.get('CHATBOT_TRUST_PROXY_HOPS', 0),
        ),
      );
      const rejectConnection = () => {
        sendError('TOO_MANY_CONNECTIONS');
        socket.disconnect();
      };
      const claim = async () => {
        const admitted = await this.limits.claimSocket(ipHash, socket.id);
        if (!socket.connected) {
          await this.limits.releaseSocket(ipHash, socket.id);
          return false;
        }
        if (!admitted) rejectConnection();
        return admitted;
      };
      const ready = claim();
      const renewal = setInterval(() => {
        void claim();
      }, 20_000).unref();
      socket.once('disconnect', () => {
        clearInterval(renewal);
        active?.abort();
        void this.limits.releaseSocket(ipHash, socket.id);
      });

      socket.use(async (_packet, next) => {
        if (!(await ready) || !socket.connected) return;
        const outcome = await this.limits.countEvent(ipHash);
        if (!socket.connected) return;
        if ('code' in outcome) {
          sendError(outcome.code, outcome.retryAfterSeconds);
          return;
        }
        next();
      });
      socket.on('chat:send', async (payload) => {
        if (!socket.connected) return;
        if (active) {
          sendError('RESPONSE_IN_PROGRESS');
          return;
        }
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          sendError('INVALID_MESSAGE');
          return;
        }
        if (
          Object.keys(payload).some(
            (key) => key !== 'message' && key !== 'conversationId',
          )
        ) {
          sendError('INVALID_MESSAGE');
          return;
        }
        const { message, conversationId } = payload as Record<string, unknown>;
        const input = Object.assign(new ChatbotMessageDto(), {
          message,
          conversationId,
        });
        if (
          validateSync(input, { whitelist: true, forbidNonWhitelisted: true })
            .length
        ) {
          sendError('INVALID_MESSAGE');
          return;
        }

        const controller = new AbortController();
        active = controller;
        try {
          const result = await this.chatbot.respond(
            ipHash,
            input.conversationId,
            input.message.trim(),
            controller.signal,
            (conversationId) => socket.emit('chat:start', { conversationId }),
            (token) => {
              if (socket.connected) socket.emit('chat:token', { token });
            },
          );
          if (socket.connected) socket.emit('chat:done', result);
        } catch (error) {
          if (!socket.connected || controller.signal.aborted) return;
          if (error instanceof ChatbotRequestError) {
            sendError(error.code, error.retryAfterSeconds);
          } else {
            this.chatbot.logFailure('Chatbot response failed', error);
            sendError('INTERNAL');
          }
        } finally {
          active = undefined;
        }
      });
    });
  }
}
