export function generateStandaloneBotCode(botUsername: string): string {
  return `// Telegram Stars Seller Bot (@${botUsername}) — Node.js 20+ (Qo'lda tasdiqlash rejimi)
// Ishga tushirish:
// TELEGRAM_BOT_TOKEN=... ADMIN_TELEGRAM_ID=... MANUAL_CARD_NUMBER="8600..." node bot.mjs

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const ADMIN_TELEGRAM_ID = process.env.ADMIN_TELEGRAM_ID || "";
const MANUAL_CARD_NUMBER = process.env.MANUAL_CARD_NUMBER || "8600 0000 0000 0000";
const MANUAL_CARD_HOLDER = process.env.MANUAL_CARD_HOLDER || "STARSFLOW ADMIN";

const FRAGMENT_HASH = process.env.FRAGMENT_HASH || "";
const FRAGMENT_COOKIE = process.env.FRAGMENT_COOKIE || "";
const USD_TO_UZS = Number(process.env.USD_TO_UZS || 12850);

const PACKAGES = [50, 100, 250, 500, 1000, 2500];
const sessions = new Map();
const orders = new Map();

async function tg(method, body) {
  const res = await fetch(\`https://api.telegram.org/bot\${BOT_TOKEN}/\${method}\`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

async function sendStarsViaFragment(username, quantity) {
  const clean = username.replace(/^@/, "");
  const searchRes = await fetch(\`https://fragment.com/api?hash=\${FRAGMENT_HASH}\`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: FRAGMENT_COOKIE },
    body: new URLSearchParams({ query: clean, quantity: String(quantity), method: "searchStarsRecipient" }),
  }).then((r) => r.json());

  if (!searchRes.found?.recipient) throw new Error("Foydalanuvchi topilmadi");

  return fetch(\`https://fragment.com/api?hash=\${FRAGMENT_HASH}\`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: FRAGMENT_COOKIE },
    body: new URLSearchParams({
      recipient: searchRes.found.recipient,
      quantity: String(quantity),
      method: "initBuyStarsRequest",
    }),
  }).then((r) => r.json());
}

function priceUzs(stars) {
  return Math.round((stars * 0.015 * 1.18 * USD_TO_UZS) / 100) * 100;
}

async function handleUpdate(update) {
  const msg = update.message;
  const cb = update.callback_query;
  const chatId = msg?.chat.id || cb?.message?.chat.id;
  const userId = msg?.from.id || cb?.from.id;
  if (!chatId || !userId) return;

  if (cb) {
    await tg("answerCallbackQuery", { callback_query_id: cb.id });

    if (cb.data === "buy") {
      const keyboard = PACKAGES.map((s) => ([{ text: \`\${s} ⭐ — \${priceUzs(s)} so'm\`, callback_data: \`pkg:\${s}\` }]));
      return tg("sendMessage", {
        chat_id: chatId,
        text: "⭐ Kerakli Stars paketini tanlang:",
        reply_markup: { inline_keyboard: keyboard },
      });
    }

    if (cb.data.startsWith("pkg:")) {
      const stars = Number(cb.data.split(":")[1]);
      sessions.set(userId, { step: "username", stars });
      return tg("sendMessage", {
        chat_id: chatId,
        text: \`\${stars} Stars uchun qabul qiluvchi @username ni kiriting:\`,
      });
    }

    if (cb.data.startsWith("admin_approve:") || cb.data.startsWith("admin_reject:")) {
      if (!ADMIN_TELEGRAM_ID || String(userId) !== ADMIN_TELEGRAM_ID) {
        return tg("sendMessage", { chat_id: chatId, text: "⛔ Faqat admin tasdiqlay oladi." });
      }
      const orderId = cb.data.split(":")[1];
      const order = orders.get(orderId);
      if (!order) return tg("sendMessage", { chat_id: chatId, text: "Buyurtma topilmadi." });

      if (cb.data.startsWith("admin_reject:")) {
        order.status = "failed";
        await tg("sendMessage", { chat_id: order.chatId, text: \`❌ Buyurtma \${orderId} rad etildi.\` });
        return tg("sendMessage", { chat_id: chatId, text: \`❌ \${orderId} rad etildi.\` });
      }

      await sendStarsViaFragment(order.recipient, order.stars);
      order.status = "delivered";
      await tg("sendMessage", {
        chat_id: order.chatId,
        text: \`✅ Buyurtma \${orderId} tasdiqlandi! \${order.stars} ⭐ \${order.recipient} ga yuborildi.\`,
      });
      return tg("sendMessage", { chat_id: chatId, text: \`✅ \${orderId} bajarildi.\` });
    }
  }

  const text = msg?.text?.trim() || "";
  if (text === "/admin") {
    if (!ADMIN_TELEGRAM_ID || String(userId) !== ADMIN_TELEGRAM_ID) {
      return tg("sendMessage", { chat_id: chatId, text: "⛔ Admin ruxsati talab qilinadi." });
    }
    const pending = [...orders.values()].filter((o) => o.status === "pending").length;
    return tg("sendMessage", {
      chat_id: chatId,
      text: \`🛠️ Bot Admin Paneli\\n• Kutilayotgan cheklar: \${pending} ta\\n• Karta: \${MANUAL_CARD_NUMBER} (\${MANUAL_CARD_HOLDER})\`,
    });
  }

  if (text === "/start") {
    sessions.delete(userId);
    return tg("sendMessage", {
      chat_id: chatId,
      text: "Assalomu alaykum! Telegram Stars sotuvchi botga xush kelibsiz.",
      reply_markup: { inline_keyboard: [[{ text: "⭐ Stars sotib olish", callback_data: "buy" }]] },
    });
  }

  const session = sessions.get(userId);
  if (session?.step === "username" && text.startsWith("@")) {
    const orderId = \`ORD-\${Date.now()}\`;
    const amount = priceUzs(session.stars);
    orders.set(orderId, { orderId, chatId, recipient: text, stars: session.stars, amount, status: "pending" });
    sessions.set(userId, { step: "receipt", orderId });
    return tg("sendMessage", {
      chat_id: chatId,
      text: \`💳 Buyurtma \${orderId}: \${session.stars} ⭐ (\${text}) — \${amount} so'm\\n\\nKarta: \${MANUAL_CARD_NUMBER} (\${MANUAL_CARD_HOLDER})\\nTo'lov chekini (skrinshot) shu yerga yuboring.\`,
    });
  }

  if (session?.step === "receipt" && (msg?.photo || msg?.document || text)) {
    const order = orders.get(session.orderId);
    sessions.delete(userId);
    if (order && ADMIN_TELEGRAM_ID) {
      await tg("sendMessage", {
        chat_id: ADMIN_TELEGRAM_ID,
        text: \`🔔 Yangi chek: \${order.orderId} (\${order.stars} ⭐ · \${order.amount} so'm) -> \${order.recipient}\`,
        reply_markup: {
          inline_keyboard: [[
            { text: "✅ Tasdiqlash", callback_data: \`admin_approve:\${order.orderId}\` },
            { text: "❌ Rad etish", callback_data: \`admin_reject:\${order.orderId}\` },
          ]],
        },
      });
    }
    return tg("sendMessage", { chat_id: chatId, text: "⏳ Chekingiz qabul qilindi. Admin tasdiqlashini kuting." });
  }
}

async function poll() {
  let offset = 0;
  console.log("Bot qo'lda tasdiqlash rejimida ishga tushdi...");
  while (true) {
    const data = await tg("getUpdates", { offset, timeout: 25 });
    for (const upd of data.result || []) {
      offset = upd.update_id + 1;
      await handleUpdate(upd).catch(console.error);
    }
  }
}

poll();
`;
}
