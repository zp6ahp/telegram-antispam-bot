import { registerCaptchaCallback } from './events/captcha-callback.js';
import { registerChatLifecycleEvents } from './events/chat-lifecycle.js';
import { registerMemberJoinEvents } from './events/member-join.js';
import { registerMessageEvents } from './events/messages.js';

/** @param {AsbBotRegistrar} bot */
export function registerEvents(bot) {
  registerCaptchaCallback(bot);
  registerChatLifecycleEvents(bot);
  registerMemberJoinEvents(bot);
  registerMessageEvents(bot);
}
