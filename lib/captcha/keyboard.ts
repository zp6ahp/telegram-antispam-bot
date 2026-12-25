/** Строит inline-клавиатуру капчи с callback_data `cap:<userId>:<index>`. */
export function buildCaptchaKeyboard(
  userId: number,
  opts: string[]
): { inline_keyboard: { text: string; callback_data: string }[][] } {
  return {
    inline_keyboard: [
      opts.map((label, i) => ({
        text: label,
        callback_data: `cap:${userId}:${i}`,
      })),
    ],
  };
}

export type CaptchaMessageOptions = {
  parse_mode: string;
  link_preview_options: { is_disabled: boolean };
  reply_markup: { inline_keyboard: { text: string; callback_data: string }[][] };
  reply_parameters?: { message_id: number; allow_sending_without_reply: boolean };
  [key: string]: unknown;
};

/** Опции sendMessage для сообщения с капчей (HTML, без превью, reply на сообщение). */
export function buildCaptchaMessageOptions({
  userId,
  opts,
  replyTo,
}: {
  userId: number;
  opts: string[];
  replyTo?: number;
}): CaptchaMessageOptions {
  const options: CaptchaMessageOptions = {
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    reply_markup: buildCaptchaKeyboard(userId, opts),
  };
  if (replyTo) {
    options.reply_parameters = { message_id: replyTo, allow_sending_without_reply: true };
  }
  return options;
}
