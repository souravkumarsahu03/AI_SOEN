import jwt from "jsonwebtoken";
import userModel from "../models/user.model.js";
import { isTokenBlacklisted } from "../services/cache.service.js";

/**
 * Pulls the bearer token from either the cookie or the Authorization header.
 * Reading `headers.authorization.split(...)` directly threw a TypeError whenever
 * the header was absent, turning "no token" into an unhandled crash path.
 */
export const extractToken = (req) => {
    if (req.cookies?.token) return req.cookies.token;

    const header = req.headers?.authorization;
    if (typeof header === 'string' && header.startsWith('Bearer ')) {
        return header.slice(7).trim();
    }

    return null;
};

export const authUser = async (req, res, next) => {
    try {
        const token = extractToken(req);

        if (!token) {
            return res.status(401).json({ error: 'Unauthorized User' });
        }

        if (await isTokenBlacklisted(token)) {
            res.clearCookie('token');
            return res.status(401).json({ error: 'Session expired, please log in again' });
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        /**
         * Resolve the real user document rather than trusting the payload alone.
         * This keeps `req.user._id` populated even for tokens issued before the
         * id was added to the payload, and rejects tokens for deleted accounts.
         */
        const user = await userModel.findById(decoded._id).select('_id email')
            || await userModel.findOne({ email: decoded.email }).select('_id email');

        if (!user) {
            return res.status(401).json({ error: 'Unauthorized User' });
        }

        req.user = { _id: user._id, email: user.email };
        req.token = token;

        next();
    } catch (error) {
        const expired = error.name === 'TokenExpiredError';
        res.status(401).json({ error: expired ? 'Session expired, please log in again' : 'Unauthorized User' });
    }
}
