import type { AsbBotRegistrar } from '@/types/domain.ts';
import { registerCaptchaCallback } from './events/captcha-callback.ts';
import { registerChatLifecycleEvents } from './events/chat-lifecycle.ts';
import { registerMemberJoinEvents } from './events/member-join.ts';
import { registerMessageEvents } from './events/messages.ts';

/** @param {AsbBotRegistrar} bot */
export function registerEvents(bot: AsbBotRegistrar): void {
  registerCaptchaCallback(bot);
  registerChatLifecycleEvents(bot);
  registerMemberJoinEvents(bot);
  registerMessageEvents(bot);
}
