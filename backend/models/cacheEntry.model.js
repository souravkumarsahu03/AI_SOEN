import mongoose from 'mongoose';

/**
 * Generic key/value store with a TTL, used as the drop-in replacement for Redis.
 *
 * MongoDB's TTL monitor deletes documents whose `expiresAt` is in the past. It
 * only sweeps about once a minute, so reads also compare `expiresAt` against
 * "now" to keep expiry exact rather than eventually-exact.
 */
const cacheEntrySchema = new mongoose.Schema({
    key: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    value: {
        type: String,
        default: ''
    },
    expiresAt: {
        type: Date,
        required: true,
        // expireAfterSeconds: 0 means "delete once expiresAt has passed"
        index: { expires: 0 }
    }
}, { timestamps: true });

const CacheEntry = mongoose.model('cacheEntry', cacheEntrySchema);

export default CacheEntry;
