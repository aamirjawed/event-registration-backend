const jwt = require('jsonwebtoken');
const Registration = require('../models/Registration');
const { sendConfirmationEmail } = require('../utils/emailService');
const { buildRegistrationQuery } = require('../utils/queryBuilder');

// @desc    Register for an event
// @route   POST /api/registrations
// @access  Public
const createRegistration = async (req, res) => {
    try {
        const { eventId, formData, registrationType } = req.body;

        // Validate required fields explicitly if needed
        if (!eventId || !formData) {
            return res.status(400).json({
                success: false,
                message: 'Please provide both eventId and form data.',
            });
        }

        // Comprehensive detection for onsite and walk-in registrations
        const regType = String(registrationType || (formData && formData.registrationType) || '').toLowerCase().trim();
        const evId = String(eventId || '').toUpperCase().trim();

        const isOnsite =
            regType === 'onsite' ||
            regType === 'walkin' ||
            regType === 'walk-in' ||
            regType === 'walk_in' ||
            evId === 'ONSITE_WALK_IN' ||
            evId.includes('ONSITE') ||
            evId.includes('WALKIN') ||
            evId.includes('WALK_IN') ||
            req.body.isOnsite === true ||
            req.body.isWalkIn === true ||
            req.body.isWalkin === true;

        const registration = await Registration.create({
            eventId,
            formData,
            registrationType: isOnsite ? 'onsite' : 'online',
            hasEntered: isOnsite,
            scannedAt: isOnsite ? new Date() : null
        });

        // Extract user email dynamically from formData (handles common keys)
        const userEmail = formData.email || formData.emailAddress || formData.Email;

        // Fire & Forget email dispatch ONLY for online registrations (skip email for onsite / walk-in)
        if (!isOnsite) {
            if (userEmail) {
                sendConfirmationEmail(userEmail, eventId, formData, registration._id);
            } else {
                console.warn("No valid user 'email' field found in formData. Confirmation email skipped.");
            }
        } else {
            console.log(`[Registration] Onsite/Walk-in registration created (${registration._id}) - Auto checked-in, email skipped.`);
        }

        res.status(201).json({
            success: true,
            data: registration,
        });
    } catch (error) {
        // Detailed error logging on the server side
        console.error('--- REGISTRATION ERROR DETAILED LOG ---');
        console.error(`Time: ${new Date().toISOString()}`);
        console.error(`Request Body: ${JSON.stringify(req.body)}`);
        console.error(`Error Stack: ${error.stack}`);
        console.error('---------------------------------------');

        // Limited error response to the client
        res.status(500).json({
            success: false,
            message: 'An internal server error occurred while processing your registration. Please try again later.',
        });
    }
};

// @desc    Get all registrations (Paginated & Filterable)
// @route   GET /api/registrations?page=1&limit=25&type=online&status=checked-in
// @access  Private
const getRegistrations = async (req, res) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const limit = parseInt(req.query.limit, 10) || 25;
        const skip = (page - 1) * limit;

        // Use the centralized query builder!
        const { query } = buildRegistrationQuery(req.query);

        // Fire all 3 database queries completely in parallel for extreme speed!
        const [total, registrations, statsAggregation] = await Promise.all([
            Registration.countDocuments(query),
            Registration.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
            Registration.aggregate([
                {
                    $group: {
                        _id: null,
                        totalUsers: { $sum: 1 },
                        totalOnline: {
                            $sum: {
                                $cond: [
                                    {
                                        $and: [
                                            { $ne: ['$eventId', 'ONSITE_WALK_IN'] },
                                            { $eq: [{ $ifNull: ['$registrationType', 'online'] }, 'online'] }
                                        ]
                                    },
                                    1,
                                    0
                                ]
                            }
                        },
                        totalOnsite: {
                            $sum: {
                                $cond: [
                                    {
                                        $or: [
                                            { $eq: ['$registrationType', 'onsite'] },
                                            { $eq: ['$eventId', 'ONSITE_WALK_IN'] }
                                        ]
                                    },
                                    1,
                                    0
                                ]
                            }
                        },
                        totalCheckedIn: { $sum: { $cond: [{ $eq: ['$hasEntered', true] }, 1, 0] } }
                    }
                }
            ])
        ]);

        const globalStats = statsAggregation[0] || { totalUsers: 0, totalOnline: 0, totalOnsite: 0, totalCheckedIn: 0 };
        delete globalStats._id;

        res.status(200).json({
            success: true,
            globalStats, // Injected the raw dashboard header counts right here!
            count: registrations.length,
            total,
            page,
            totalPages: Math.ceil(total / limit),
            data: registrations,
        });
    } catch (error) {
        console.error('--- FETCH REGISTRATIONS ERROR DETAILED LOG ---');
        console.error(`Error Stack: ${error.stack}`);
        console.error('----------------------------------------------');

        res.status(500).json({
            success: false,
            message: 'Failed to retrieve registrations.',
        });
    }
};

// @desc    Get the last 4 checked-in users
// @route   GET /api/registrations/recent
// @access  Private (or Public depending on your frontend needs)
const getRecentCheckins = async (req, res) => {
    try {
        const recentUsers = await Registration.find({ hasEntered: true })
            .sort({ scannedAt: -1 }) // Sort by scan time descending (newest first)
            .limit(4)
            .lean();

        if (!recentUsers) {
            return res.status(404).json({ success: false, message: 'No recent check-ins found' });
        }

        res.status(200).json({ success: true, count: recentUsers.length, data: recentUsers });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Server error retrieving recent check-ins' });
    }
};

// @desc    Get a single registration data (for Receipt Reprints)
// @route   GET /api/registrations/:id
// @access  Private
const getRegistration = async (req, res) => {
    try {
        const registration = await Registration.findById(req.params.id);

        if (!registration) {
            return res.status(404).json({ success: false, message: 'Registration not found' });
        }

        res.status(200).json({ success: true, data: registration });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Server error retrieving registration' });
    }
};

// @desc    Securely reprint a receipt (requires password)
// @route   POST /api/registrations/:id/reprint
// @access  Public (protected manually by body password)
const reprintReceipt = async (req, res) => {
    try {
        const { password } = req.body;

        // Convert to string to avoid JSON integer strict equality bugs
        if (String(password) !== String(process.env.REPRINT_PASSWORD)) {
            return res.status(401).json({ success: false, message: 'Incorrect Supervisor Password' });
        }

        const registration = await Registration.findById(req.params.id);
        if (!registration) {
            return res.status(404).json({ success: false, message: 'Registration not found' });
        }

        res.status(200).json({ success: true, data: registration });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error processing reprint request' });
    }
};

// @desc    Delete a registration
// @route   DELETE /api/registrations/:id
// @access  Private
const deleteRegistration = async (req, res) => {
    try {
        const registration = await Registration.findByIdAndDelete(req.params.id);
        if (!registration) {
            return res.status(404).json({ success: false, message: 'Registration not found' });
        }
        res.status(200).json({ success: true, message: 'Registration deleted' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error deleting registration' });
    }
};

// @desc    Mark registration as entered
// @route   PUT /api/registrations/:id/enter
// @access  Private
const markAsEntered = async (req, res) => {
    try {
        const registration = await Registration.findByIdAndUpdate(
            req.params.id,
            { hasEntered: true, scannedAt: new Date() },
            { new: true }
        );
        if (!registration) {
            return res.status(404).json({ success: false, message: 'Registration not found' });
        }
        res.status(200).json({ success: true, data: registration });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error updating registration' });
    }
};

// @desc    Resend confirmation email
// @route   POST /api/registrations/:id/resend
// @access  Private
const resendEmail = async (req, res) => {
    try {
        const registration = await Registration.findById(req.params.id);
        if (!registration) {
            return res.status(404).json({ success: false, message: 'Registration not found' });
        }

        const formData = registration.formData;
        const userEmail = formData.email || formData.emailAddress || formData.Email;

        if (userEmail) {
            // Pass 'true' at the end to flag it as a resend!
            await sendConfirmationEmail(userEmail, registration.eventId, formData, registration._id, true);
            res.status(200).json({ success: true, message: 'Email resent successfully' });
        } else {
            res.status(400).json({ success: false, message: 'No email found in user data' });
        }
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error resending email' });
    }
};

// @desc    Scan QR Code to check in
// @route   GET /api/registrations/:id/scan
// @access  Hybrid (Public Read / Admin Write)
const scanQR = async (req, res) => {
    try {
        const registration = await Registration.findById(req.params.id);

        if (!registration) {
            return res.status(404).send('<h1 style="text-align:center; margin-top:50px;">Error 404: Ticket not found</h1>');
        }

        // 1. Check for Admin Security Badge (The Bearer Token)
        let isAdmin = false;
        if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
            try {
                const token = req.headers.authorization.split(' ')[1];
                const decoded = jwt.verify(token, process.env.JWT_SECRET);
                if (decoded) isAdmin = true;
            } catch (err) {
                // Invalid token - just fallback to normal attendee mode
            }
        }

        // 2. SCENARIO A: Official Sunmi Scanner (Write Mode)
        if (isAdmin) {
            if (registration.hasEntered) {
                const time = registration.scannedAt ? new Date(registration.scannedAt).toLocaleString() : 'already';
                return res.status(400).json({
                    success: false,
                    message: '❌ ALREADY SCANNED',
                    details: `This ticket was scanned at: ${time}`,
                    code: 'ALREADY_SCANNED'
                });
            }

            // Execute the physical check-in!
            registration.hasEntered = true;
            registration.scannedAt = new Date();
            await registration.save();

            return res.status(200).json({
                success: true,
                message: '✅ ACCESS GRANTED',
                details: 'Check-in successful!',
                registrationData: registration.formData
            });
        } 
        
        // 3. SCENARIO B: Personal Phone / Attendee (Read-Only Mode)
        else {
            // Because normal phones open URLs in Safari/Chrome, we render a beautiful HTML ticket!
            const name = registration.formData.name || registration.formData.Name || 'Event Attendee';
            const email = registration.formData.email || registration.formData.emailAddress || formData.Email || '';
            const statusColor = registration.hasEntered ? '#22c55e' : '#6b7280';
            const statusText = registration.hasEntered ? `✅ Checked In` : '🎫 Valid Ticket';
            const checkInTime = registration.hasEntered ? `<p style="color: #888; font-size: 12px; margin-top: 5px;">At: ${new Date(registration.scannedAt).toLocaleString()}</p>` : '';

            return res.status(200).send(`
                <html>
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background: #f3f4f6; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; padding: 20px;">
                    <div style="background: white; padding: 40px 30px; border-radius: 20px; box-shadow: 0 10px 25px rgba(0,0,0,0.05); max-width: 350px; width: 100%; text-align: center;">
                        <h2 style="color: #111; margin-bottom: 5px; font-size: 24px;">${name}</h2>
                        <p style="color: #6b7280; margin-top: 0; font-size: 14px;">${email}</p>
                        
                        <hr style="border: 0; border-top: 1px dashed #e5e7eb; margin: 25px 0;" />
                        
                        <div style="background: #f9fafb; padding: 20px; border-radius: 12px; border: 1px solid #f3f4f6;">
                            <h4 style="margin: 0; color: #9ca3af; text-transform: uppercase; font-size: 11px; letter-spacing: 1.5px;">Ticket Status</h4>
                            <p style="color: ${statusColor}; font-weight: 700; font-size: 22px; margin: 12px 0 0 0;">
                                ${statusText}
                            </p>
                            ${checkInTime}
                        </div>
                        
                        <p style="color: #9ca3af; font-size: 13px; margin-top: 30px; line-height: 1.5;">
                            Please present this screen or your QR code to the staff at the entrance doors.
                        </p>
                    </div>
                </body>
                </html>
            `);
        }

    } catch (error) {
        console.error("Scanning Error:", error);
        res.status(500).json({ success: false, message: 'Server error processing scan' });
    }
};

// @desc    Export all registrations to perfectly formatted CSV (Supports URL filters!)
// @route   GET /api/registrations/export?type=online&status=checked-in
// @access  Private (or Public depending on middleware)
const exportRegistrations = async (req, res) => {
    try {
        // Use the centralized query builder!
        const { query, filenamePrefix } = buildRegistrationQuery(req.query);

        // Fetch exact matching registrations directly from MongoDB natively!
        // Using .lean() guarantees memory won't overflow when generating massive CSVs
        const registrations = await Registration.find(query).sort({ createdAt: -1 }).lean();

        // Gather all unique dynamic keys from everyone's formData dynamically!
        let dynamicKeys = new Set();
        registrations.forEach(reg => {
            if (reg.formData) {
                Object.keys(reg.formData).forEach(key => dynamicKeys.add(String(key).trim()));
            }
        });

        // Priority fields to push to the absolute left of the CSV
        // This ensures they match the requested visual order perfectly
        const priorityKeys = ['name', 'email', 'phone', 'mobile', 'organization', 'companyName', 'company', 'designation', 'linkedinProfile'];

        let formDataHeaders = Array.from(dynamicKeys).sort((a, b) => {
            let indexA = priorityKeys.indexOf(a);
            let indexB = priorityKeys.indexOf(b);
            if (indexA === -1) indexA = 999;
            if (indexB === -1) indexB = 999;
            return indexA - indexB;
        });

        // Fixed fields on the right side (Removed Registration_ID and Event_ID to make it cleaner)
        const fixedHeaders = ['Type', 'Status', 'Registration_Date', 'Check-In_Time'];

        // Build Top Row (Dynamic Form Data FIRST, then internal Tracking fields)
        const allHeaders = [...formDataHeaders, ...fixedHeaders];
        let csvContent = allHeaders.join(',') + '\n';

        // Build Data Rows
        registrations.forEach(reg => {
            const row = [];

            // Add user form data values FIRST
            formDataHeaders.forEach(key => {
                let val = reg.formData && reg.formData[key] !== undefined ? reg.formData[key] : '';
                val = String(val).replace(/"/g, '""'); // Escaping double quotes for raw CSV format
                val = val.replace(/\r?\n/g, ' '); // Strip literal linebreaks
                row.push(`"${val}"`);
            });

            // Add internal tracking values LAST
            const isRegOnsite = reg.registrationType === 'onsite' || reg.eventId === 'ONSITE_WALK_IN';
            row.push(`"${isRegOnsite ? 'ONSITE' : 'ONLINE'}"`);
            row.push(`"${reg.hasEntered ? 'Checked-In' : 'Pending'}"`);
            row.push(`"${new Date(reg.createdAt).toLocaleString()}"`);
            row.push(`"${reg.scannedAt ? new Date(reg.scannedAt).toLocaleString() : '-'}"`);

            csvContent += row.join(',') + '\n';
        });

        // Send actual CSV file to client automatically 
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${filenamePrefix}_registrations_export.csv"`);
        res.status(200).send(csvContent);

    } catch (error) {
        console.error("Export Error:", error);
        res.status(500).json({ success: false, message: 'Server error exporting data' });
    }
};

module.exports = {
    createRegistration,
    getRegistrations,
    getRecentCheckins,
    getRegistration,
    reprintReceipt,
    deleteRegistration,
    markAsEntered,
    resendEmail,
    scanQR,
    exportRegistrations,
};
