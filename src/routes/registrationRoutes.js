const express = require('express');
const router = express.Router();
const {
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
} = require('../controllers/registrationController');

const { protect } = require('../middlewares/authMiddleware');

router.route('/').post(createRegistration).get(protect, getRegistrations);
router.route('/export').get(protect, exportRegistrations); // Keep BEFORE /:id to prevent routing clashes
router.route('/recent').get(getRecentCheckins); // Make sure this is BEFORE /:id
// HYBRID AUTH: Allows attendees to see their ticket, but only Admins can trigger the checkin!
router.route('/:id/scan').get(scanQR);
router.route('/:id/reprint').post(reprintReceipt);
router.route('/:id').get(getRegistration).delete(protect, deleteRegistration);
router.route('/:id/enter').put(markAsEntered);
router.route('/:id/resend').post(protect, resendEmail);

module.exports = router;
