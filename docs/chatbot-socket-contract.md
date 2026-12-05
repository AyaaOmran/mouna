# Chatbot Socket.IO contract

Connect anonymously to namespace `/chat` on the API origin. The Socket.IO transport path is `/socket.io`. Set `VITE_CHATBOT_SOCKET_URL` to an API origin such as `http://localhost:3000`. Add the exact React origins to the backend's `CORS_ORIGIN` allowlist. [Arabic handoff and React hook](chatbot-frontend-handoff.md)

```ts
const socket = io(`${new URL(import.meta.env.VITE_CHATBOT_SOCKET_URL).origin}/chat`, {
  transports: ['websocket', 'polling'],
  tryAllTransports: true,
});
```

| Direction | Event | Exact payload example |
| --- | --- | --- |
| Client → server | `chat:send` | `{ "message": "أين أجد اشتراكاتي؟" }` or `{ "message": "وكيف أتابعها؟", "conversationId": "0123456789abcdef0123456789abcdef" }` |
| Server → client | `chat:start` | `{ "conversationId": "0123456789abcdef0123456789abcdef" }` |
| Server → client | `chat:token` | `{ "token": "افتح «حسابي»" }` |
| Server → client | `chat:done` | `{ "conversationId": "0123456789abcdef0123456789abcdef", "remaining": { "minute": 9, "day": 49 } }` |
| Server → client | `chat:error` | `{ "code": "RATE_LIMITED_MINUTE", "message": "بلغت حدّ الرسائل لهذه الدقيقة. يرجى الانتظار قليلاً.", "retryAfterSeconds": 43 }` |

Send one nonblank message of up to 1000 characters at a time. Conversation IDs are 32 lowercase hexadecimal characters. Save the ID in `chat:start` and use the ID in `chat:done` as the latest confirmation. An expired, unknown, or foreign ID is replaced transparently. Only the original IP bucket can resume history. Remaining counts reflect quota at admission. Invalid messages count toward the event flood guard only.

| Code | Arabic message | Retry seconds | UI |
| --- | --- | --- | --- |
| `INVALID_MESSAGE` | أرسل رسالة من حرف واحد إلى 1000 حرف، وتحقّق من معرّف المحادثة إن وجد. | Absent | Let the visitor correct the message. |
| `RESPONSE_IN_PROGRESS` | يرجى الانتظار حتى يكتمل الردّ الحالي. | Absent | Keep the current reply streaming if it already started. |
| `RATE_LIMITED_MINUTE` | بلغت حدّ الرسائل لهذه الدقيقة. يرجى الانتظار قليلاً. | Window TTL | Show a countdown. |
| `RATE_LIMITED_DAY` | بلغت حدّ الرسائل اليومي. يمكنك العودة بعد تجديد الحدّ. | Window TTL | Show a friendly daily-limit message. |
| `FLOOD_LIMITED` | وصلت أحداث كثيرة خلال وقت قصير. يرجى المحاولة بعد قليل. | Window TTL | Pause sending. |
| `BUSY` | المحادثة مشغولة الآن. يرجى المحاولة بعد قليل. | Global TTL, provider delay, or capacity estimate | Show a friendly message and pause sending. |
| `TOO_MANY_CONNECTIONS` | هناك اتصالات كثيرة من شبكتك. أغلق إحدى النوافذ وحاول مجدداً. | Absent | Ask the visitor to close a tab before reconnecting manually. The server disconnects this socket. |
| `CHATBOT_DISABLED` | المحادثة غير متاحة حالياً. يرجى المحاولة لاحقاً. | Absent | Show unavailable state and link to support. |
| `EMPTY_RESPONSE` | لم يصل ردّ. جرّب إعادة إرسال سؤالك. | Absent | Discard partial text and allow retry. |
| `INTERNAL` | تعذّر إكمال الردّ. يرجى المحاولة مرة أخرى. | Absent | Discard partial text and allow retry. |

Default limits are 10 accepted messages per 60-second window and 50 per 24-hour window for each IP bucket. Windows begin with the first accepted message. A separate limit of 30 socket events per minute counts all incoming application events. Global defaults are 15 accepted messages per minute and an optional daily cap that is disabled at 0. The socket limit is 5 per IP bucket. Each API process retains up to 10 active conversations per IP bucket, 500 total, with a 30-minute idle expiry.

Socket.IO reconnects after network failures. Discard interrupted text and let the visitor initiate another send. The server aborts the upstream request on disconnect. Previously emitted tokens are not replayed. Reuse the saved conversation ID after reconnect. Conversation history is process-local, so reconnecting to a different process can start a new conversation. Use a manual reconnect after a server-initiated disconnect. See [Socket.IO client options](https://socket.io/docs/v4/client-options/#tryalltransports).
