const jwt = require('jsonwebtoken');

const protect = (req, res, next) => {
    let token;

    if (
        req.headers.authorization &&
        req.headers.authorization.startsWith('Bearer')
    ) {
        try {
            // Get token from header
            token = req.headers.authorization.split(' ')[1];

            // Verify token
            const decoded = jwt.verify(token, process.env.JWT_SECRET);

            // We only store the email in the payload
            const adminEmails = process.env.ADMIN_EMAILS
                ? process.env.ADMIN_EMAILS.split(',')
                : [];

            if (!adminEmails.includes(decoded.email)) {
                return res.status(401).json({ success: false, message: 'Not authorized as an admin' });
            }

            req.admin = { email: decoded.email };
            next();
        } catch (error) {
            console.error(error);
            return res.status(401).json({ success: false, message: 'Not authorized, token failed' });
        }
    }

    if (!token) {
        return res.status(401).json({ success: false, message: 'Not authorized, no token' });
    }
};

module.exports = { protect };
