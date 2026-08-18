require('dotenv').config();
const nodemailer = require('nodemailer');

async function testEmail() {
    const transporter = nodemailer.createTransport({
        host: process.env.EMAIL_HOST,
        port: process.env.EMAIL_PORT,
        secure: false,
        auth: {
            user: process.env.EMAIL_USER,
            pass: process.env.EMAIL_PASS,
        },
    });

    try {
        console.log("Attempting to connect to Brevo SMTP...");
        const info = await transporter.sendMail({
            from: `"Event Registration" <${process.env.EMAIL_FROM || process.env.EMAIL_USER}>`,
            to: process.env.EMAIL_FROM,
            subject: `SMTP Test Backend`,
            text: 'Testing SMTP connection directly from Node',
        });
        console.log("Email sent! ID: ", info.messageId);
    } catch (e) {
        console.error("SMTP FATAL ERROR:", e);
    }
}
testEmail();
