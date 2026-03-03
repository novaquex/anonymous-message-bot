require('dotenv').config();
const {
    Client,
    GatewayIntentBits,
    EmbedBuilder,
    ActionRowBuilder,
    UserSelectMenuBuilder,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ButtonBuilder,
    ButtonStyle,
    Events,
    MessageFlags
} = require('discord.js');
const { v4: uuidv4 } = require('uuid');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers
    ]
});

// โหลดค่าจาก .env
const PANEL_CHANNEL_ID   = process.env.PANNEL_CHANNEL_ID;
const LOG_CHANNEL_ID     = process.env.LOG_CHANNEL_ID;
const RESULT_CHANNEL_ID  = process.env.RESULT_CHANNEL_ID;

if (!PANEL_CHANNEL_ID || !LOG_CHANNEL_ID || !RESULT_CHANNEL_ID) {
    console.error('❌ ขาดการตั้งค่า PANNEL_CHANNEL_ID, LOG_CHANNEL_ID หรือ RESULT_CHANNEL_ID ใน .env');
    process.exit(1);
}

const messages = new Map();

client.once(Events.ClientReady, () => {
    console.log(`Logged in as ${client.user.tag}`);
});

client.on('interactionCreate', async interaction => {
    try {
        // 1. คำสั่ง /setup-panel
        if (interaction.isChatInputCommand() && interaction.commandName === 'setup-panel') {
            if (interaction.channelId !== PANEL_CHANNEL_ID) {
                return interaction.reply({ content: 'ใช้ได้เฉพาะในช่องแผงควบคุม', flags: MessageFlags.Ephemeral });
            }

            const embed = new EmbedBuilder()
                .setColor('#00ffaa')
                .setTitle('📬 ฝากบอกลับ ไม่ระบุตัวตน')
                .setDescription('อยากบอกอะไรใครสักคน แต่ไม่อยากให้รู้ว่าเป็นใคร?\n\n• ส่งข้อความ + คำใบ้\n• ตอบกลับได้ (ส่ง DM ตรงไปหาคุณ)\n• **ห้ามส่งถึงตัวเอง**')
                .setImage('https://img2.pic.in.th/ChatGPT-Image-Feb-28-2026-05_06_39-PM.png')   // เปลี่ยนได้ตามต้องการ
                .setThumbnail('https://img2.pic.in.th/ChatGPT-Image-Feb-28-2026-04_55_47-PM.png')
                .setFooter({ text: 'ไม่ระบุชื่อผู้ส่ง • ปลอดภัย' });

            const button = new ButtonBuilder()
                .setCustomId('start_send')
                .setLabel('📩 ฝากบอกเลย')
                .setStyle(ButtonStyle.Success)
                .setEmoji('✉️');

            await interaction.channel.send({ embeds: [embed], components: [new ActionRowBuilder().addComponents(button)] });

            return interaction.reply({ content: 'สร้างแผงเรียบร้อย', flags: MessageFlags.Ephemeral });
        }

        // 2. ปุ่มเริ่มส่ง
        if (interaction.isButton() && interaction.customId === 'start_send') {
            const menu = new UserSelectMenuBuilder()
                .setCustomId('select_user')
                .setPlaceholder('เลือกผู้รับ...')
                .setMinValues(1)
                .setMaxValues(1);

            return interaction.reply({
                embeds: [new EmbedBuilder().setDescription('เลือกคนที่อยากฝากบอก')],
                components: [new ActionRowBuilder().addComponents(menu)],
                flags: MessageFlags.Ephemeral
            });
        }

        // 3. เลือกผู้รับ → เปิด modal
        if (interaction.isUserSelectMenu() && interaction.customId === 'select_user') {
            const user = interaction.users.first();
            if (!user) return interaction.reply({ content: 'ไม่พบผู้ใช้', flags: MessageFlags.Ephemeral });

            const member = await interaction.guild.members.fetch(user.id).catch(() => null);
            const name = member?.displayName || user.username;

            const modal = new ModalBuilder()
                .setCustomId(`msg_${user.id}`)
                .setTitle(`ฝากบอกถึง ${name}`);

            modal.addComponents(
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder().setCustomId('msg').setLabel('ข้อความ').setStyle(TextInputStyle.Paragraph).setRequired(true)
                ),
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder().setCustomId('hint').setLabel('คำใบ้เกี่ยวกับตัวคุณ').setStyle(TextInputStyle.Short).setRequired(true)
                )
            );

            return interaction.showModal(modal);
        }

        // 4. ส่งข้อความฝากบอก (ต้นทาง)
        if (interaction.isModalSubmit() && interaction.customId.startsWith('msg_')) {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            const recipientId = interaction.customId.split('_')[1];
            const msg = interaction.fields.getTextInputValue('msg');
            const hint = interaction.fields.getTextInputValue('hint');
            const senderId = interaction.user.id;

            if (senderId === recipientId) {
                return interaction.editReply({ content: '❌ ห้ามส่งถึงตัวเอง' });
            }

            const id = uuidv4();
            messages.set(id, { senderId, recipientId, hint, content: msg, replies: [] });

            const resultCh = await client.channels.fetch(RESULT_CHANNEL_ID);
            const logCh = await client.channels.fetch(LOG_CHANNEL_ID);

            let recipientUser;
            try {
                recipientUser = await client.users.fetch(recipientId);
            } catch {}

            const avatarURL = recipientUser?.displayAvatarURL({ size: 512 }) || null;

            const notifyEmbed = new EmbedBuilder()
                .setColor('#00ff88')
                .setAuthor({ name: `มีคนฝากข้อความมาหาคุณ!`, iconURL: avatarURL })
                .setDescription(`<@${recipientId}> นี่ข้อความฝากมาถึงคุณโดยเฉพาะเลยนะคะ ♡`)
                .addFields(
                    { name: 'คำใบ้', value: hint || 'ไม่มีคำใบ้', inline: true },
                    { name: 'ข้อความ', value: msg || '—' }
                )
                .setThumbnail(avatarURL)
                .setTimestamp()
                .setFooter({ text: `ID: ${id.slice(0,8)} • กดปุ่มด้านล่างเพื่อตอบกลับ` });

            const replyBtn = new ButtonBuilder()
                .setCustomId(`reply_${id}`)
                .setLabel('ตอบกลับ')
                .setStyle(ButtonStyle.Success)
                .setEmoji('↩️');

            await resultCh.send({
                content: `<@${recipientId}>`,
                embeds: [notifyEmbed],
                components: [new ActionRowBuilder().addComponents(replyBtn)],
                allowedMentions: { parse: ['users'] }
            });

            await logCh.send({
                embeds: [new EmbedBuilder()
                    .setColor('#ff5555')
                    .setTitle('ส่งฝากบอกใหม่')
                    .addFields(
                        { name: 'จาก', value: `<@${senderId}>`, inline: true },
                        { name: 'ถึง', value: `<@${recipientId}>`, inline: true },
                        { name: 'คำใบ้', value: hint },
                        { name: 'ข้อความ', value: msg }
                    )]
            });

            await interaction.editReply({ content: 'ส่งเรียบร้อยแล้ว!' });
        }

        // 5. ปุ่มตอบกลับ (เฉพาะผู้รับกดได้)
        if (interaction.isButton() && interaction.customId.startsWith('reply_')) {
            const id = interaction.customId.split('_')[1];
            const data = messages.get(id);
            if (!data) {
                return interaction.reply({ content: 'ข้อความนี้หมดอายุหรือถูกลบแล้ว', flags: MessageFlags.Ephemeral });
            }

            if (interaction.user.id !== data.recipientId) {
                return interaction.reply({
                    content: `ข้อความนี้สำหรับ <@${data.recipientId}> เท่านั้นนะคะ คุณกดไม่ได้จ้า ♡`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const modal = new ModalBuilder()
                .setCustomId(`reply_${id}`)
                .setTitle('ตอบกลับข้อความฝากบอก');

            modal.addComponents(
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder().setCustomId('reply').setLabel('ข้อความตอบกลับ').setStyle(TextInputStyle.Paragraph).setRequired(true)
                ),
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder().setCustomId('hintr').setLabel('คำใบ้ที่อยากให้ผู้ส่งทาย').setStyle(TextInputStyle.Short).setRequired(true)
                )
            );

            return interaction.showModal(modal);
        }

        // 6. ส่งคำตอบกลับ + DM
        if (interaction.isModalSubmit() && interaction.customId.startsWith('reply_')) {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            const id = interaction.customId.split('_')[1];
            const data = messages.get(id);
            if (!data) return interaction.editReply({ content: 'ไม่พบข้อมูลข้อความ' });

            const replyText = interaction.fields.getTextInputValue('reply');
            const hintr = interaction.fields.getTextInputValue('hintr');

            const resultCh = await client.channels.fetch(RESULT_CHANNEL_ID);
            const logCh = await client.channels.fetch(LOG_CHANNEL_ID);

            const publicEmbed = new EmbedBuilder()
                .setColor('#5865f2')
                .setTitle('↩️ มีการตอบกลับข้อความฝากบอก')
                .addFields(
                    { name: 'คำใบ้', value: hintr, inline: true },
                    { name: 'ข้อความตอบกลับ', value: replyText }
                )
                .setTimestamp()
                .setFooter({ text: 'ตอบกลับแบบไม่ระบุตัวตน' });

            const btn = new ButtonBuilder()
                .setCustomId(`reply_${id}`)
                .setLabel('ตอบกลับต่อ')
                .setStyle(ButtonStyle.Secondary);

            await resultCh.send({ embeds: [publicEmbed], components: [new ActionRowBuilder().addComponents(btn)] });

            await logCh.send({
                embeds: [new EmbedBuilder()
                    .setColor('#00d26d')
                    .setTitle('มีการตอบกลับ')
                    .addFields(
                        { name: 'จาก', value: `<@${interaction.user.id}>`, inline: true },
                        { name: 'ถึง (ต้นทาง)', value: `<@${data.senderId}>`, inline: true },
                        { name: 'คำใบ้', value: hintr },
                        { name: 'ข้อความ', value: replyText }
                    )]
            });

            // ส่ง DM ไปผู้ส่ง + บอกว่าใครตอบ
            try {
                const sender = await client.users.fetch(data.senderId);
                const replier = interaction.user;

                const dmEmbed = new EmbedBuilder()
                    .setColor('#00aaff')
                    .setTitle('📩 มีคนตอบกลับข้อความฝากบอกของคุณแล้ว!')
                    .setDescription(`จาก **${replier.tag}** ${replier.toString()}`)
                    .addFields(
                        { name: 'คำใบ้ของคุณ', value: data.hint || '—' },
                        { name: 'คำใบ้จากผู้ตอบ', value: hintr },
                        { name: 'ข้อความตอบกลับ', value: replyText }
                    )
                    .setThumbnail(replier.displayAvatarURL({ size: 128 }))
                    .setTimestamp();

                await sender.send({ embeds: [dmEmbed] });
            } catch (e) {
                console.log(`ส่ง DM ไม่ได้: ${data.senderId}`);
            }

            await interaction.editReply({ content: 'ตอบกลับสำเร็จ → ผู้ส่งต้นทางได้รับแจ้งทาง DM แล้ว' });
        }

    } catch (err) {
        console.error(err);
        if (!interaction.replied && !interaction.deferred) {
            interaction.reply({ content: 'เกิดข้อผิดพลาด กรุณาลองใหม่', flags: MessageFlags.Ephemeral }).catch(() => {});
        }
    }
});

client.login(process.env.BOT_TOKEN).catch(console.error);