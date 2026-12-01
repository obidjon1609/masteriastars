import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCustomEmojiTag,
  parseTelegramRichHtml,
  stripTelegramCustomEmojis,
} from './telegramRichText';

test('formatCustomEmojiTag emits tg-emoji tag when enabled and falls back cleanly', () => {
  assert.equal(
    formatCustomEmojiTag('5368324170671202286', '⭐', true),
    '<tg-emoji emoji-id="5368324170671202286">⭐</tg-emoji>',
  );
  assert.equal(formatCustomEmojiTag('5368324170671202286', '⭐', false), '⭐');
  assert.equal(formatCustomEmojiTag('abc-not-digits', '💎', true), '💎');
});

test('stripTelegramCustomEmojis restores plain fallback emojis', () => {
  const input =
    '<tg-emoji emoji-id="5368324170671202286">⭐</tg-emoji> <b>StarsFlow</b> <tg-emoji emoji-id="5206607081334906820">✅</tg-emoji>';
  assert.equal(stripTelegramCustomEmojis(input), '⭐ <b>StarsFlow</b> ✅');
});

test('parseTelegramRichHtml parses blockquotes, spoilers, custom emojis, and blocks unsafe links', () => {
  const ast = parseTelegramRichHtml(
    '<tg-emoji emoji-id="5368324170671202286">⭐</tg-emoji> <b>Salom</b> <tg-spoiler>START10</tg-spoiler>\n<blockquote expandable><b>Karta:</b> <code>8600 1204</code></blockquote>\n<a href="javascript:alert(1)">Xavfli</a>',
  );

  assert.equal(ast[0].type, 'customEmoji');
  if (ast[0].type === 'customEmoji') {
    assert.equal(ast[0].emojiId, '5368324170671202286');
    assert.equal(ast[0].fallback, '⭐');
  }

  const spoiler = ast.find((n) => n.type === 'spoiler');
  assert.ok(spoiler && spoiler.type === 'spoiler');

  const quote = ast.find((n) => n.type === 'blockquote');
  assert.ok(quote && quote.type === 'blockquote');
  if (quote && quote.type === 'blockquote') {
    assert.equal(quote.expandable, true);
    assert.equal(quote.children.some((c) => c.type === 'code' && c.value === '8600 1204'), true);
  }

  // Unsafe javascript: href must degrade to plain text instead of link node
  assert.equal(ast.some((n) => n.type === 'link'), false);
});
