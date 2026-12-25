/** Строит inline-клавиатуру капчи с callback_data `cap:<userId>:<index>`. */
export function buildCaptchaKeyboard(/** @type {any} */ userId, /** @type {any} */ opts) {
  return {
    inline_keyboard: [
      opts.map((/** @type {any} */ label, /** @type {any} */ i) => ({
        text: label,
        callback_data: `cap:${userId}:${i}`,
      })),
    ],
  };
}

/** Опции sendMessage для сообщения с капчей (HTML, без превью, reply на сообщение). */
export function buildCaptchaMessageOptions(/** @type {any} */ { userId, opts, replyTo }) {
  /** @type {Record<string, any>} */
  const options = {
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    reply_markup: buildCaptchaKeyboard(userId, opts),
  };
  if (replyTo) {
    options.reply_parameters = { message_id: replyTo, allow_sending_without_reply: true };
  }
  return options;
}
