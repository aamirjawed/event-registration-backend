require('dotenv').config();
const app = require('./app');
const connectDB = require('./config/db');

// ==========================================
// SCALABILITY: SECURE SERVER BOOTSTRAPPING
// ==========================================
const startServer = async () => {
    try {
        // 1. Force the thread to halt until MongoDB Atlas successfully confirms a live connection
        await connectDB();

        // 2. Only THEN do we physically open the server up to internet traffic!
        const PORT = process.env.PORT || 5000;
        app.listen(PORT, () => {
            console.log(`✅ Secure Boot Complete. Server is actively listening on port ${PORT}`);
        });
    } catch (error) {
        console.error("❌ CRITICAL: Failed to establish Database connection! Aborting server boot.");
        process.exit(1);
    }
};

startServer();
