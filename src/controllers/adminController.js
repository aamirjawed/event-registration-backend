const jwt = require('jsonwebtoken');

// @desc    Admin login via whitelisted email
// @route   POST /api/admin/login
// @access  Public
const loginAdmin = async (req, res) => {
    try {
        const { email } = req.body;

        if (!email) {
            return res.status(400).json({ success: false, message: 'Please provide an email' });
        }

        const adminEmails = process.env.ADMIN_EMAILS
            ? process.env.ADMIN_EMAILS.split(',')
            : [];

        if (adminEmails.includes(email)) {
            // Generate Token
            const token = jwt.sign({ email }, process.env.JWT_SECRET, {
                expiresIn: '30d',
            });

            res.status(200).json({
                success: true,
                token,
                message: 'Admin login successful',
            });
        } else {
            res.status(401).json({
                success: false,
                message: 'Unauthorized: Email is not whitelisted',
            });
        }
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: 'Server error during admin login' });
    }
};

module.exports = { loginAdmin };
