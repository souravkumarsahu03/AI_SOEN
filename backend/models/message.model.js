import mongoose from 'mongoose';

/**
 * Chat history for a project.
 *
 * Messages used to exist only in the browser's React state, so a refresh — or a
 * collaborator joining later — saw an empty conversation. They live here now and
 * are replayed when a project is opened.
 *
 * `senderId` is a string rather than an ObjectId because the AI participant uses
 * the sentinel id "ai", which is not a real user document.
 */
const messageSchema = new mongoose.Schema({
    project: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'project',
        required: true,
        index: true
    },
    senderId: {
        type: String,
        required: true
    },
    senderEmail: {
        type: String,
        required: true
    },
    message: {
        type: String,
        required: true
    },
    isAi: {
        type: Boolean,
        default: false
    }
}, { timestamps: true });

messageSchema.index({ project: 1, createdAt: 1 });

const Message = mongoose.model('message', messageSchema);

export default Message;
