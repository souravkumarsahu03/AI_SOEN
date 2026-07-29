import mongoose from 'mongoose';


const projectSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true,
    },
    owner: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "user",
        required: true
    },
    users: [
        {
            type: mongoose.Schema.Types.ObjectId,
            ref: "user"
        }
    ],
    /**
     * WebContainer file tree, shaped as { "app.js": { file: { contents: "..." } } }.
     * Stored as Mixed because filenames are arbitrary keys. Previously the tree
     * lived only in React state, so every generated project was lost on refresh.
     */
    fileTree: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    }
}, { timestamps: true })


/**
 * Project names are unique per owner rather than globally. The original global
 * unique index meant the first user to create "test" blocked that name for
 * everyone else on the platform.
 */
projectSchema.index({ owner: 1, name: 1 }, { unique: true });


const Project = mongoose.model("project", projectSchema);

export default Project;
