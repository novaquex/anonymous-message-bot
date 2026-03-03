require('dotenv').config();
const { REST, Routes } = require('discord.js');

const commands = [
    {
        name: 'setup-panel',
        description: 'สร้างแผงควบคุมฝากบอก (ใช้ครั้งเดียว)',
    }
];

const rest = new REST({ version: '10' }).setToken(process.env.BOT_TOKEN);

(async () => {
    try {
        console.log('เริ่ม deploy คำสั่ง...');

        await rest.put(
            Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
            { body: commands }
        );

        console.log('Deploy คำสั่งสำเร็จ! คุณสามารถใช้ /setup-panel ได้แล้ว');
    } catch (error) {
        console.error('Deploy ล้มเหลว:', error);
    }
})();