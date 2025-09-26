{
  "name": "discord-bank",
  "version": "1.0.0",
  "main": "index.js",
  "scripts": {
    "start": "node index.js"
  },
  "dependencies": {
    "discord.js": "^14.11.0",
    "better-sqlite3": "^8.3.0"
  }
}// index.js
const { Client, IntentsBitField, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, InteractionType } = require('discord.js');
const Database = require('better-sqlite3');
const db = new Database('./bank.db');

// إنشاء جدول الحسابات
db.prepare(`
  CREATE TABLE IF NOT EXISTS accounts (
    userId TEXT PRIMARY KEY,
    username TEXT,
    balance INTEGER DEFAULT 0,
    bank INTEGER DEFAULT 0,
    lastDaily INTEGER DEFAULT 0
  )
`).run();

const client = new Client({
  intents: [
    IntentsBitField.Flags.Guilds,
    IntentsBitField.Flags.GuildMessages,
    IntentsBitField.Flags.MessageContent,
  ]
});

const CURRENCY = 'ر.س';
const PREFIX = '!';

function ensureAccount(user) {
  let acc = db.prepare('SELECT * FROM accounts WHERE userId = ?').get(user.id);
  if (!acc) {
    db.prepare('INSERT INTO accounts (userId, username, balance, bank, lastDaily) VALUES (?, ?, ?, ?, ?)').run(user.id, user.tag, 0, 0, 0);
    acc = db.prepare('SELECT * FROM accounts WHERE userId = ?').get(user.id);
  }
  return acc;
}

async function sendMenu(channel) {
  const embed = new EmbedBuilder()
    .setTitle('🏦 بنك السيرفر')
    .setDescription('اضغط الأزرار عشان تشيك رصيدك، تستخدم يومي، تحول، تسحب أو تودع.')
    .setColor(0x00AE86);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('balance').setLabel('💰 رصيدي').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('daily').setLabel('🎁 يومي').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('deposit').setLabel('📥 إيداع').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('withdraw').setLabel('📤 سحب').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('transfer').setLabel('🔁 تحويل').setStyle(ButtonStyle.Danger),
  );

  await channel.send({ embeds: [embed], components: [row] });
}

client.once('ready', () => {
  console.log(`Ready: ${client.user.tag}`);
});

// أمر لإرسال القائمة
client.on('messageCreate', (msg) => {
  if (msg.author.bot) return;
  if (!msg.guild) return;
  if (msg.content === `${PREFIX}bank` || msg.content === `${PREFIX}بنك`) {
    sendMenu(msg.channel);
  }

  // أمر تحويل نصي: !حول @user 100
  if (msg.content.startsWith(`${PREFIX}حول`) || msg.content.startsWith(`${PREFIX}transfer`)) {
    const parts = msg.content.split(/\s+/);
    const mention = msg.mentions.users.first();
    const amount = parseInt(parts[2] || parts[1]);
    if (!mention) return msg.reply('علّم اللي تبي تحول له بمنشن.');
    if (!amount || amount <= 0) return msg.reply('حط مبلغ صحيح أكبر من صفر.');
    const sender = ensureAccount(msg.author);
    if (sender.balance < amount) return msg.reply('ما عندك فلوس كفاية.');
    ensureAccount(mention);
    db.prepare('UPDATE accounts SET balance = balance - ? WHERE userId = ?').run(amount, msg.author.id);
    db.prepare('UPDATE accounts SET balance = balance + ? WHERE userId = ?').run(amount, mention.id);
    return msg.reply(`تم تحويل ${amount} ${CURRENCY} إلى ${mention.tag}`);
  }
});

client.on('interactionCreate', async (interaction) => {
  if (interaction.type === InteractionType.ModalSubmit) {
    // لو عملت مودال مستقبلًا
    return;
  }

  if (!interaction.isButton()) return;
  const acc = ensureAccount(interaction.user);

  if (interaction.customId === 'balance') {
    const embed = new EmbedBuilder()
      .setTitle(`💳 رصيد ${interaction.user.username}`)
      .addFields(
        { name: 'المحفظة', value: `${acc.balance} ${CURRENCY}`, inline: true },
        { name: 'البنك', value: `${acc.bank} ${CURRENCY}`, inline: true }
      )
      .setColor(0xFFD700);
    return interaction.reply({ embeds: [embed], ephemeral: true });
  }

  if (interaction.customId === 'daily') {
    const now = Date.now();
    const reward = 100;
    const DAY = 24 * 60 * 60 * 1000;
    if (now - acc.lastDaily < DAY) {
      const remain = DAY - (now - acc.lastDaily);
      const hrs = Math.floor(remain / (60*60*1000));
      const mins = Math.floor((remain % (60*60*1000)) / (60*1000));
      return interaction.reply({ content: `استلمت اليومي، جرب بعد ${hrs} ساعة و ${mins} دقيقة.`, ephemeral: true });
    }
    db.prepare('UPDATE accounts SET balance = balance + ?, lastDaily = ? WHERE userId = ?').run(reward, now, acc.userId);
    return interaction.reply({ content: `🎁 استلمت ${reward} ${CURRENCY} يومياً!`, ephemeral: true });
  }

  if (interaction.customId === 'deposit') {
    // نودع كل الأموال من المحفظة للبنك كمثال
    db.prepare('UPDATE accounts SET bank = bank + balance, balance = 0 WHERE userId = ?').run(acc.userId);
    return interaction.reply({ content: `📥 تم إيداع كل فلوسك في البنك.`, ephemeral: true });
  }

  if (interaction.customId === 'withdraw') {
    db.prepare('UPDATE accounts SET balance = balance + bank, bank = 0 WHERE userId = ?').run(acc.userId);
    return interaction.reply({ content: `📤 تم سحب كل الفلوس من البنك للمحفظة.`, ephemeral: true });
  }

  if (interaction.customId === 'transfer') {
    // نطلب من المستخدم استخدام الأمر النصي أو نضيف مودال لاحقًا
    return interaction.reply({ content: '🔁 للتحويل استخدم الأمر: `!حول @user المبلغ` أو اكتب المبلغ بعد المنشن.', ephemeral: true });
  }
});

client.login(process.env.BOT_TOKEN);
