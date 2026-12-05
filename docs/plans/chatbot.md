# Customer chatbot plan

1. Read the customer specification, feature notes, contract, working code, and repository rules. Build short Arabic knowledge files with source comments, keep uncertain product details in a separate open-question file, and prepare 40 golden questions.
2. Use the public `/chat` namespace on the shared Socket.IO server. Keep bounded, expiring conversation state and use Redis for IP and global limits.
3. Document socket integration and update feature status and progress. Verify with a stubbed provider before any live smoke requests.

The existing `CORS_ORIGIN` allowlist covers the React origin. The initial Claude-only configuration has been superseded by the [provider settings](../features/chatbot.md#security-and-configuration) and a provider-independent token estimate.

The [socket protocol](../chatbot-socket-contract.md) is documented separately from the REST contract.
