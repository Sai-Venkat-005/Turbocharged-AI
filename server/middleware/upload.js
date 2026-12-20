const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function makeUploader(subfolder) {
    const storage = multer.diskStorage({
        destination: path.join(__dirname, '..', 'public', 'uploads', subfolder),
        filename(req, file, cb) {
            const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
            const unique = crypto.randomBytes(8).toString('hex');
            cb(null, `custom-${Date.now()}-${unique}${ext}`); // custom-* is git-ignored
        },
    });

    return multer({
        storage,
        limits: { fileSize: 5 * 1024 * 1024 },
        fileFilter(req, file, cb) {
            if (!ALLOWED_TYPES.has(file.mimetype)) {
                return cb(new Error('Only JPEG, PNG or WEBP images are allowed.'));
            }
            cb(null, true);
        },
    });
}

module.exports = {
    uploadCarImage: makeUploader('cars'),
    uploadSpareImage: makeUploader('spares'),
};
