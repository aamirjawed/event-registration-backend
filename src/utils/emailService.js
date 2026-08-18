const nodemailer = require('nodemailer');
const QRCode = require('qrcode');

const sendConfirmationEmail = async (userEmail, eventId, formData, registrationId, isResend = false) => {
    try {
        // 1. Generate QR Code containing a direct URL to scan and check-in
        const name = formData.name || formData.Name || '';
        const email = formData.email || formData.Email || formData.emailAddress || userEmail;
        const phone = formData.phone || formData.Phone || formData.mobile || '';
        const company = formData.companyName || formData.organization || formData.company || '';
        const designation = formData.designation || formData.Designation || '';
        
        const params = new URLSearchParams();
        if (registrationId) params.append('id', String(registrationId));
        if (name) params.append('n', name);
        if (email) params.append('e', email);
        if (phone) params.append('p', phone);
        if (company) params.append('c', company);
        if (designation) params.append('d', designation);

        const qrData = `https://event-registration-frontend-three.vercel.app/attendee?${params.toString()}`;

        // Generate QR code as a base64 encoded data URI
        const qrCodeDataUri = await QRCode.toDataURL(qrData);

        // Convert base64 data to buffer for email attachment
        const base64Data = qrCodeDataUri.replace(/^data:image\/png;base64,/, "");
        const qrBuffer = Buffer.from(base64Data, 'base64');

        // 2. Set up Nodemailer transporter
        const transporter = nodemailer.createTransport({
            host: process.env.EMAIL_HOST,
            port: process.env.EMAIL_PORT,
            secure: false, // true for 465, false for other ports
            auth: {
                user: process.env.EMAIL_USER,
                pass: process.env.EMAIL_PASS,
            },
        });

        // 3. Email configuration
        const subjectLine = isResend
            ? `Update: Your Ticket for Event ${eventId} (Resent: ${Date.now().toString().slice(-4)})`
            : `Registration Confirmed 🎉 - Event ${eventId}`;

        const mailOptions = {
            from: `"Event Registration" <${process.env.EMAIL_FROM || process.env.EMAIL_USER}>`,
            to: userEmail,
            subject: subjectLine,
            text: 'Thank you for registering! Please find your registration QR code attached.',
            html: `
        <div style="font-family: sans-serif; padding: 20px; max-width: 600px; margin: auto; border: 1px solid #eaeaea; border-radius: 10px;">
          <h2 style="color: #333; text-align: center;">Registration Successful 🎉</h2>
          <p style="font-size: 16px; color: #555;">Thank you for registering for the event <strong>${eventId}</strong>.</p>
          <p style="font-size: 16px; color: #555;">Your registration details have been securely stored.</p>
          
          <div style="text-align: center; margin: 30px 0; padding: 20px; background-color: #f9f9f9; border-radius: 8px;">
             <p style="margin-bottom: 15px; font-weight: bold; color: #222;">Scan this QR code at the entrance:</p>
             <!-- Formally mapping the CID so Gmail doesn't mark it as a hidden payload -->
             <img src="cid:qrcode" alt="Your QR Code" style="width: 200px; height: 200px; border: 4px solid white; box-shadow: 0 4px 12px rgba(0,0,0,0.1); border-radius: 10px;" />
          </div>
          
          <hr style="border: none; border-top: 1px solid #eaeaea;"/>
          <p style="font-size: 0.8em; color: #999; text-align: center;">Generated automatically. Please do not reply. (Ref: ${Date.now()})</p>
        </div>
      `,
            attachments: [
                {
                    filename: 'registration-qrcode.png',
                    content: qrBuffer,
                    encoding: 'base64',
                    cid: 'qrcode' // same cid value as in the html img src if you want to embed inline
                }
            ]
        };

        // 4. Send the email
        const info = await transporter.sendMail(mailOptions);

        // Critical: Nodemailer can technically "succeed" the connection but still return a list of rejected recipient string addresses!
        if (info.rejected && info.rejected.length > 0) {
            throw new Error('SMTP connection succeeded, but Brevo forcibly rejected these specific addresses: ' + info.rejected.join(', '));
        }

        console.log(`Confirmation email sent to ${userEmail}. Message ID: ${info.messageId}`);

    } catch (error) {
        console.error('------- SMTP CRITICAL ERROR -------');
        console.error(error.message);
        console.error('-----------------------------------');
        // Throw the error violently so it kills the API request and alerts the Dashboard!
        throw new Error('Email Delivery Failed: ' + error.message);
    }
};

module.exports = {
    sendConfirmationEmail,
};
