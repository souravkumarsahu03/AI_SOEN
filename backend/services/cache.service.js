import mongoose from 'mongoose';
import CacheEntry from '../models/cacheEntry.model.js';

/**
 * Cache / token-blacklist abstraction.
 *
 * The project originally depended on a free Redis instance that has since been
 * deleted, which made every authenticated request log Redis connection errors.
 * Nothing here needs Redis' data structures — it only stores short-lived keys —
 * so the default driver is MongoDB, which the app already connects to.
 *
 * Drivers (choose with CACHE_DRIVER):
 *   auto    - Redis when REDIS_URL is set, otherwise MongoDB. (default)
 *   mongo   - MongoDB collection with a TTL index. No extra infrastructure.
 *   redis   - Redis via ioredis, for when a Redis instance is available again.
 *   memory  - Per-process Map. Fine for a single dev server, lost on restart.
 *
 * Every driver degrades to the in-memory store if its backend is unreachable,
 * so a cache outage can never take authentication down with it.
 */

const TTL_DEFAULT_SECONDS = 60 * 60 * 24;

/* ------------------------------------------------------------------ memory */

const memoryStore = new Map();

const memoryDriver = {
    name: 'memory',
    async get(key) {
        const entry = memoryStore.get(key);
        if (!entry) return null;
        if (entry.expiresAt <= Date.now()) {
            memoryStore.delete(key);
            return null;
        }
        return entry.value;
    },
    async set(key, value, ttlSeconds) {
        memoryStore.set(key, {
            value: String(value),
            expiresAt: Date.now() + ttlSeconds * 1000
        });
    },
    async del(key) {
        memoryStore.delete(key);
    }
};

// Bound the memory store so a long-running process cannot leak expired keys.
const sweepInterval = setInterval(() => {
    const now = Date.now();
    for (const [ key, entry ] of memoryStore) {
        if (entry.expiresAt <= now) memoryStore.delete(key);
    }
}, 60_000);
sweepInterval.unref?.();

/* ------------------------------------------------------------------- mongo */

const mongoDriver = {
    name: 'mongo',
    async get(key) {
        const entry = await CacheEntry.findOne({
            key,
            expiresAt: { $gt: new Date() }
        }).lean();

        return entry ? entry.value : null;
    },
    async set(key, value, ttlSeconds) {
        await CacheEntry.findOneAndUpdate(
            { key },
            {
                key,
                value: String(value),
                expiresAt: new Date(Date.now() + ttlSeconds * 1000)
            },
            { upsert: true, new: true }
        );
    },
    async del(key) {
        await CacheEntry.deleteOne({ key });
    }
};

/* ------------------------------------------------------------------- redis */

let redisClient = null;

async function createRedisDriver() {
    // Imported lazily so the app runs even when ioredis is not installed.
    const { default: Redis } = await import('ioredis');

    redisClient = process.env.REDIS_URL
        ? new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 2, lazyConnect: false })
        : new Redis({
            host: process.env.REDIS_HOST || '127.0.0.1',
            port: Number(process.env.REDIS_PORT || 6379),
            password: process.env.REDIS_PASSWORD || undefined,
            maxRetriesPerRequest: 2
        });

    redisClient.on('connect', () => console.log('[cache] Redis connected'));
    redisClient.on('error', (error) => console.warn('[cache] Redis error:', error.message));

    return {
        name: 'redis',
        async get(key) {
            return await redisClient.get(key);
        },
        async set(key, value, ttlSeconds) {
            await redisClient.set(key, String(value), 'EX', ttlSeconds);
        },
        async del(key) {
            await redisClient.del(key);
        }
    };
}

/* ---------------------------------------------------------------- selection */

let driverPromise = null;

async function resolveDriver() {
    const configured = (process.env.CACHE_DRIVER || 'auto').toLowerCase();
    const hasRedisConfig = Boolean(process.env.REDIS_URL || process.env.REDIS_HOST);

    if (configured === 'memory') {
        console.log('[cache] driver: memory');
        return memoryDriver;
    }

    if (configured === 'redis' || (configured === 'auto' && hasRedisConfig)) {
        try {
            const driver = await createRedisDriver();
            console.log('[cache] driver: redis');
            return driver;
        } catch (error) {
            console.warn(`[cache] Redis unavailable (${error.message}); falling back to MongoDB`);
        }
    }

    console.log('[cache] driver: mongo (no Redis required)');
    return mongoDriver;
}

function getDriver() {
    if (!driverPromise) driverPromise = resolveDriver();
    return driverPromise;
}

/**
 * Runs an operation on the active driver, degrading to the memory store when
 * the backing service is unreachable. Cache problems must never surface as
 * request failures.
 */
async function withDriver(operation, fallbackValue = null) {
    try {
        const driver = await getDriver();
        return await operation(driver);
    } catch (error) {
        console.warn('[cache] operation failed, using memory fallback:', error.message);
        try {
            return await operation(memoryDriver);
        } catch {
            return fallbackValue;
        }
    }
}

export const cacheGet = (key) => withDriver((d) => d.get(key));

export const cacheSet = (key, value, ttlSeconds = TTL_DEFAULT_SECONDS) =>
    withDriver((d) => d.set(key, value, ttlSeconds));

export const cacheDel = (key) => withDriver((d) => d.del(key));

/* -------------------------------------------------------- token blacklist */

const blacklistKey = (token) => `blacklist:${token}`;

/**
 * Invalidates a token on logout. The TTL matches the JWT lifetime — once the
 * token expires on its own there is nothing left to block, so the entry can go.
 */
export const blacklistToken = (token, ttlSeconds = TTL_DEFAULT_SECONDS) =>
    cacheSet(blacklistKey(token), 'logout', ttlSeconds);

export const isTokenBlacklisted = async (token) =>
    Boolean(await cacheGet(blacklistKey(token)));

/** Reports which driver ended up active — surfaced on the /health endpoint. */
export const cacheStatus = async () => {
    const driver = await getDriver();
    return {
        driver: driver.name,
        mongoConnected: mongoose.connection.readyState === 1
    };
};

export default { cacheGet, cacheSet, cacheDel, blacklistToken, isTokenBlacklisted, cacheStatus };
