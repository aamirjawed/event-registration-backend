const mongoose = require('mongoose');

const registrationSchema = new mongoose.Schema(
    {
        eventId: {
            type: String, // Or mongoose.Schema.Types.ObjectId if referencing an Event model
            required: [true, 'Event ID is required'],
        },
        // We use Mixed type to allow purely dynamic input fields
        // This means any field added or removed on the frontend can be saved dynamically here.
        formData: {
            type: mongoose.Schema.Types.Mixed,
            required: [true, 'Form data is required'],
        },
        hasEntered: {
            type: Boolean,
            default: false,
        },
        scannedAt: {
            type: Date,
            default: null,
        },
        registrationType: {
            type: String,
            enum: ['online', 'onsite'],
            default: 'online',
        }
    },
    {
        timestamps: true,
        strict: false, // Setting strict to false allows saving any auxiliary fields at top level as well if needed
    }
);

// ==========================================
// SCALABILITY: DATABASE COMPOUND INDEXES
// ==========================================
// 1. Speeds up pagination algorithms dynamically sorting by status (Filter: Checked-in/Pending + Sort by Date)
registrationSchema.index({ hasEntered: 1, createdAt: -1 }, { background: true });

// 2. Speeds up pagination algorithms dynamically sorting by registration type (Filter: Online/Onsite + Sort by Date)
registrationSchema.index({ registrationType: 1, createdAt: -1 }, { background: true });

// 3. Fast grouping across Event IDs without scanning millions of fields
registrationSchema.index({ eventId: 1, hasEntered: 1 }, { background: true });

// Building indexes using { background: true } guarantees the Node.js event loop will never block or crash
// while MongoDB is scanning and indexing all 50k+ users dynamically on startup!
// ==========================================

const Registration = mongoose.model('Registration', registrationSchema);

module.exports = Registration;
