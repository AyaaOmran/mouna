import { Module } from '@nestjs/common';
import { RealtimeModule } from '../modules/realtime/realtime.module.js';
import { ChatbotGateway } from './chatbot.gateway.js';
import { ChatbotService } from './chatbot.service.js';
import { ChatbotLimits } from './chatbot-limits.service.js';

@Module({
  imports: [RealtimeModule],
  providers: [ChatbotService, ChatbotGateway, ChatbotLimits],
})
export class ChatbotModule {}
