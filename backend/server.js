import 'dotenv/config';
import http from 'http';
import app from './app.js';
import connect from './db/db.js';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import userModel from './models/user.model.js';
import { generateResult } from './services/ai.service.js';
import { isProjectMember, saveMessage, getMessages } from './services/project.service.js';
import { isTokenBlacklisted } from './services/cache.service.js';

const port = Number(process.env.PORT || 3000);

const server = http.createServer(app);

const allowedOrigins = (process.env.CORS_ORIGIN || '*')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);

const io = new Server(server, {
    cors: {
        origin: allowedOrigins.includes('*') ? true : allowedOrigins,
        credentials: true
    },
    maxHttpBufferSize: 5e6
});


/**
 * Socket handshake guard.
 *
 * This used to verify only that the token was valid, then join whatever
 * projectId the client asked for — so any logged-in user could listen in on any
 * project's chat by supplying its id. Membership is now checked explicitly.
 */
io.use(async (socket, next) => {
    try {
        const token = socket.handshake.auth?.token
            || socket.handshake.headers?.authorization?.split(' ')[ 1 ];

        const projectId = socket.handshake.query?.projectId;

        if (!token) {
            return next(new Error('Authentication error: missing token'));
        }

        if (!mongoose.Types.ObjectId.isValid(projectId)) {
            return next(new Error('Invalid projectId'));
        }

        if (await isTokenBlacklisted(token)) {
            return next(new Error('Authentication error: session expired'));
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        const user = await userModel.findById(decoded._id).select('_id email')
            || await userModel.findOne({ email: decoded.email }).select('_id email');

        if (!user) {
            return next(new Error('Authentication error: unknown user'));
        }

        const project = await isProjectMember({ projectId, userId: user._id });

        if (!project) {
            return next(new Error('You are not a member of this project'));
        }

        socket.user = { _id: user._id.toString(), email: user.email };
        socket.project = project;

        next();
    } catch (error) {
        next(new Error(error.name === 'TokenExpiredError' ? 'Session expired' : 'Authentication error'));
    }
})


io.on('connection', socket => {

    socket.roomId = socket.project._id.toString();
    socket.join(socket.roomId);

    console.log(`${socket.user.email} joined project ${socket.roomId}`);

    socket.on('project-message', async data => {
        try {
            const text = String(data?.message ?? '').trim();

            if (!text) return;

            // Trust the authenticated identity, not whatever the client claims.
            const outgoing = {
                message: text,
                sender: { _id: socket.user._id, email: socket.user.email }
            };

            socket.broadcast.to(socket.roomId).emit('project-message', outgoing);

            await saveMessage({
                projectId: socket.roomId,
                senderId: socket.user._id,
                senderEmail: socket.user.email,
                message: text
            });

            if (!text.includes('@ai')) return;

            const prompt = text.replace(/@ai/g, '').trim();

            // Lets the room see that a reply is on the way.
            io.to(socket.roomId).emit('ai-typing', { typing: true });

            // Recent history gives the model context for follow-up questions.
            const history = (await getMessages({
                projectId: socket.roomId,
                userId: socket.user._id,
                limit: 10
            })).map(m => ({
                role: m.sender._id === 'ai' ? 'model' : 'user',
                text: m.message
            }));

            const result = await generateResult(prompt, history);

            await saveMessage({
                projectId: socket.roomId,
                senderId: 'ai',
                senderEmail: 'AI',
                message: result,
                isAi: true
            });

            io.to(socket.roomId).emit('ai-typing', { typing: false });

            io.to(socket.roomId).emit('project-message', {
                message: result,
                sender: { _id: 'ai', email: 'AI' }
            });

        } catch (error) {
            /**
             * A rejected promise inside a socket handler is unhandled by default
             * and takes the process down under Node's default behaviour. Report
             * it into the room instead.
             */
            console.error('project-message failed:', error);

            io.to(socket.roomId).emit('ai-typing', { typing: false });

            socket.emit('project-message', {
                message: JSON.stringify({ text: `⚠️ ${error.message || 'Something went wrong.'}` }),
                sender: { _id: 'ai', email: 'AI' }
            });
        }
    });

    socket.on('disconnect', () => {
        socket.leave(socket.roomId);
    });
});


/**
 * Binds to `port`, stepping to the next one while the port is taken.
 *
 * The 'listening' handler is registered once, outside the retry loop: passing a
 * callback to `server.listen()` registers a fresh one-time listener on every
 * attempt, and they all fire together on the eventual successful bind — which
 * made the server claim to be running on five ports at once.
 */
const startServer = (currentPort, attemptsLeft = 10) => {
    const handleError = (error) => {
        if (error.code === 'EADDRINUSE' && attemptsLeft > 0) {
            console.log(`Port ${currentPort} is busy. Trying ${currentPort + 1}...`);
            startServer(currentPort + 1, attemptsLeft - 1);
        } else {
            console.error(error);
            process.exit(1);
        }
    };

    server.once('error', handleError);
    server.listen(currentPort);
};

server.on('listening', () => {
    const boundPort = server.address().port;
    console.log(`Server is running on port ${boundPort}`);

    if (boundPort !== port) {
        console.warn(`NOTE: set VITE_API_URL=http://localhost:${boundPort} in frontend/.env`);
    }
});


/**
 * The database connection is awaited before listening so requests cannot arrive
 * while Mongoose is still connecting, and a bad MONGODB_URI fails loudly at boot
 * rather than as a confusing error on the first request.
 */
connect()
    .then(() => startServer(port))
    .catch((error) => {
        console.error('Failed to start server:', error.message);
        process.exit(1);
    });


process.on('unhandledRejection', (reason) => {
    console.error('Unhandled promise rejection:', reason);
});
