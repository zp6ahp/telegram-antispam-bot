/** Строит inline-клавиатуру капчи с callback_data `cap:<userId>:<index>`. */
/** @param {any} userId @param {string[]} opts @returns {{ inline_keyboard: { text: string, callback_data: string }[][] }} */
export function buildCaptchaKeyboard(
  userId: any,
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

/** Опции sendMessage для сообщения с капчей (HTML, без превью, reply на сообщение). */
/** @param {{ userId: any, opts: string[], replyTo?: any }} input @returns {Record<string, any>} */
export function buildCaptchaMessageOptions({
  userId,
  opts,
  replyTo,
}: {
  userId: any;
  opts: string[];
  replyTo?: any;
}): Record<string, any> {
  const options: Record<string, any> = {
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    reply_markup: buildCaptchaKeyboard(userId, opts),
  };
  if (replyTo) {
    options.reply_parameters = { message_id: replyTo, allow_sending_without_reply: true };
  }
  return options;
}
