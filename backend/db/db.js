import mongoose from "mongoose";
import projectModel from "../models/project.model.js";

/**
 * Brings existing documents in line with the current schema.
 *
 * Projects created before `owner` existed have no owner field, which would break
 * the per-owner unique index. The first entry in `users` is the creator, so it
 * is promoted to owner.
 */
async function migrate() {
    const orphans = await projectModel.find({
        owner: { $exists: false },
        'users.0': { $exists: true }
    }).select('users').lean();

    for (const project of orphans) {
        await projectModel.updateOne(
            { _id: project._id },
            { $set: { owner: project.users[ 0 ] } }
        );
    }

    if (orphans.length) {
        console.log(`Backfilled owner on ${orphans.length} legacy project(s)`);
    }
}

/**
 * Rebuilds indexes to match the schema. This is what drops the old *global*
 * unique index on project name, which stopped two different users from ever
 * naming a project the same thing.
 */
async function syncIndexes() {
    try {
        await projectModel.syncIndexes();
    } catch (error) {
        console.warn(
            'Index sync skipped:', error.message,
            '\nIf this is a duplicate-key error, remove the duplicate projects and restart.'
        );
    }
}

async function connect() {
    if (!process.env.MONGODB_URI) {
        throw new Error('MONGODB_URI is not set. Copy backend/.env.example to backend/.env.');
    }

    await mongoose.connect(process.env.MONGODB_URI);
    console.log("Connected to MongoDB");

    await migrate();
    await syncIndexes();
}

export default connect;
