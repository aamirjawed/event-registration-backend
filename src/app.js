const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

const app = express();

const path = require('path');

// ==========================================
// SCALABILITY: RATE LIMITING SHIELD
// ==========================================
// Restrict each IP to 300 requests every 15 minutes (20 req/min average)
// This prevents infinite loop scanners and malicious bots from draining the SMTP email queue
const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 300,
    message: { success: false, message: 'Too many requests from this IP! Rate Limit Triggered. Try again later.' }
});

// Protect all backend API calls natively
app.use('/api/', globalLimiter);
// ==========================================

// ==========================================
// CORS CONFIGURATION (Production & Development)
// ==========================================
const allowedOrigins = [
    'https://event-registration-frontend-three.vercel.app',
    'http://localhost:5173',
    'http://localhost:3000',
    'http://localhost:5000',
];

if (process.env.FRONTEND_URL) {
    allowedOrigins.push(process.env.FRONTEND_URL.replace(/\/$/, ''));
}
if (process.env.CLIENT_URL) {
    allowedOrigins.push(process.env.CLIENT_URL.replace(/\/$/, ''));
}

app.use(
    cors({
        origin: function (origin, callback) {
            // Allow mobile apps, Sunmi scanner, Postman, and server requests (origin is undefined)
            if (!origin) return callback(null, true);

            // Allow exact matches or any vercel preview deployment
            const isAllowed =
                allowedOrigins.includes(origin) ||
                origin.endsWith('.vercel.app');

            if (isAllowed) {
                callback(null, true);
            } else {
                callback(new Error(`CORS blocked for origin: ${origin}`));
            }
        },
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    })
);

// ==========================================
// SCALABILITY: JSON PAYLOAD MEMORY SHIELD
// ==========================================
// By capping the JSON parser precisely at 500kb, it's physically impossible for massive 
// JSON blobs to exhaust Node.js V8 memory heaps and crash the backend!
app.use(express.json({ limit: '500kb' }));
// ==========================================

// Serve static frontend files for the dashboard
app.use(express.static(path.join(__dirname, '../public')));

// Route Imports
const registrationRoutes = require('./routes/registrationRoutes');
const adminRoutes = require('./routes/adminRoutes');

// Routes
app.get('/', (req, res) => {
    res.json({ message: 'Welcome to the backend API!' });
});

app.use('/api/registrations', registrationRoutes);
app.use('/api/admin', adminRoutes);

module.exports = app;
