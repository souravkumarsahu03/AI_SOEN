import express from 'express';
import morgan from 'morgan';
import userRoutes from './routes/user.routes.js';
import aiRoutes from './routes/ai.routes.js';
import projectRoutes from './routes/project.routes.js';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import mongoose from 'mongoose';
import { cacheStatus } from './services/cache.service.js';
import { aiStatus } from './services/ai.service.js';

const app = express();

/**
 * CORS_ORIGIN accepts a comma-separated list. It defaults to "*" so local
 * development works out of the box, but a deployment should pin it to the real
 * frontend origin — credentials cannot be sent to a wildcard origin.
 */
const allowedOrigins = (process.env.CORS_ORIGIN || '*')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);

app.use(cors({
    origin: allowedOrigins.includes('*') ? true : allowedOrigins,
    credentials: true
}));

app.use(morgan('dev'));
app.use(express.json({ limit: '5mb' })); // generated file trees can be large
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());


app.use('/users', userRoutes);
app.use('/projects', projectRoutes);
app.use('/ai', aiRoutes);


app.get('/', (req, res) => {
    res.json({ status: 'ok', service: 'AI_SOEN backend' });
});

/** Quick way to confirm Mongo, the cache driver and the AI key are all wired up. */
app.get('/health', async (req, res) => {
    const cache = await cacheStatus();

    res.json({
        status: mongoose.connection.readyState === 1 ? 'ok' : 'degraded',
        mongo: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
        cache,
        ai: aiStatus()
    });
});

// Unknown route — respond with JSON so the client never has to parse an HTML error page.
app.use((req, res) => {
    res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Final safety net: without this, a throw inside a handler kills the response.
app.use((err, req, res, next) => {
    console.error('Unhandled error:', err);
    res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

export default app;
