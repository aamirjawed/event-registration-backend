const buildRegistrationQuery = (queryObj) => {
    const { type, status, search } = queryObj;
    let query = {};
    let andConditions = [];
    let filenamePrefix = 'all';

    // 1. Filter by Registration Type ('online' vs 'onsite' and backwards compatibility)
    if (type && type !== 'all') {
        if (type === 'online') {
            andConditions.push({
                $and: [
                    { eventId: { $ne: 'ONSITE_WALK_IN' } },
                    {
                        $or: [
                            { registrationType: 'online' },
                            { registrationType: { $exists: false } },
                            { registrationType: null }
                        ]
                    }
                ]
            });
        } else if (type === 'onsite' || type === 'walkin' || type === 'walk-in' || type === 'walk_in') {
            andConditions.push({
                $or: [
                    { registrationType: 'onsite' },
                    { eventId: 'ONSITE_WALK_IN' }
                ]
            });
        } else {
            andConditions.push({ registrationType: type });
        }
        filenamePrefix = type;
    }

    // 2. Filter by Check-in Status
    if (status === 'checked-in') {
        andConditions.push({ hasEntered: true });
        filenamePrefix += '_checked-in';
    } else if (status === 'pending') {
        andConditions.push({ hasEntered: false });
        filenamePrefix += '_pending';
    }

    // 3. Search Filter (Dynamic text search across likely Identity Fields)
    if (search) {
        const searchRegex = new RegExp(search, 'i');
        andConditions.push({
            $or: [
                { 'formData.name': { $regex: searchRegex } },
                { 'formData.Name': { $regex: searchRegex } },
                { 'formData.email': { $regex: searchRegex } },
                { 'formData.Email': { $regex: searchRegex } },
                { 'formData.emailAddress': { $regex: searchRegex } }
            ]
        });
        filenamePrefix += '_search_' + search.replace(/[^a-z0-9]/gi, '_').toLowerCase();
    }

    // Safely structure Mongoose rules
    if (andConditions.length > 0) {
        query.$and = andConditions;
    }

    return { query, filenamePrefix };
};

module.exports = {
    buildRegistrationQuery
};
