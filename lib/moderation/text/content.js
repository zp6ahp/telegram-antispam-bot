export function analyzeCaps(text, st) {
  const letters = Array.from(String(text || '')).filter((c) => /\p{L}/u.test(c));
  if (letters.length < st.minLength) return { hit: false };
  const upper = letters.filter((c) => c === c.toUpperCase() && c !== c.toLowerCase()).length;
  const percent = Math.round((upper / letters.length) * 100);
  if (percent >= st.percent) {
    return { hit: true, reason: `Слишком много заглавных букв (${percent}%)` };
  }
  return { hit: false };
}

export function analyzeEmoji(text, st) {
  const matches = String(text || '').match(/\p{Extended_Pictographic}/gu) || [];
  if (matches.length > st.maxCount) {
    return { hit: true, reason: `Слишком много эмодзи (${matches.length})` };
  }
  return { hit: false };
}

export function isChannelForward(msg) {
  if (!msg || msg.is_automatic_forward) return false;
  if (msg.forward_origin?.type === 'channel') return true;
  if (msg.forward_from_chat?.type === 'channel') return true;
  return false;
}
