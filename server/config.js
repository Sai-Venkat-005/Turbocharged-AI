require('dotenv').config();
const path = require('path');

module.exports = {
    port: Number(process.env.PORT) || 8000,
    sessionSecret: process.env.SESSION_SECRET || 'dev-secret-change-me',
    dbFile: path.resolve(__dirname, process.env.DB_FILE || './data/turbocharged.db'),
    seedAdminUsername: process.env.SEED_ADMIN_USERNAME || 'admin',
    seedAdminPassword: process.env.SEED_ADMIN_PASSWORD || 'admin',

    // Support assistant (support-agent/, a separate Python service). The chat
    // widget and /admin/support only appear when the URL and JWT secret are set.
    supportAgentUrl: (process.env.SUPPORT_AGENT_URL || '').replace(/\/+$/, ''),
    supportJwtSecret: process.env.SUPPORT_JWT_SECRET || '', // = JWT_SECRET in support-agent/.env
    agentApiToken: process.env.AGENT_API_TOKEN || '', // = APP_API_TOKEN in support-agent/.env
    agentConsoleKey: process.env.AGENT_CONSOLE_KEY || '', // = AGENT_CONSOLE_KEY in support-agent/.env
};

module.exports.supportEnabled = Boolean(module.exports.supportAgentUrl && module.exports.supportJwtSecret);
