import projectModel from '../models/project.model.js';
import messageModel from '../models/message.model.js';
import mongoose from 'mongoose';


export const createProject = async ({ name, userId }) => {

    if (!name) {
        throw new Error("Name is required");
    }
    if (!userId) {
        throw new Error("User is required");
    }

    let project;
    try {
        project = await projectModel.create({
            name,
            owner: userId,
            users: [ userId ]
        });
    } catch (error) {
        if (error.code === 11000) { // Duplicate key error code in MongoDB
            throw new Error("You already have a project with this name");
        }
        throw error; // Re-throw the error if it's not a duplicate key error
    }


    return project;

}

export const getAllProjectByUserId = async ({ userId }) => {
    if (!userId) {
        throw new Error('UserId is required')
    }

    const allUserProjects = await projectModel.find({
        users: userId
    }).sort({ updatedAt: -1 })

    return allUserProjects
}

export const addUsersToProject = async ({ projectId, users, userId }) => {

    if (!projectId) {
        throw new Error("projectId is required")
    }

    if (!mongoose.Types.ObjectId.isValid(projectId)) {
        throw new Error("Invalid projectId")
    }

    if (!users) {
        throw new Error("users are required")
    }

    if (!Array.isArray(users) || users.some(userId => !mongoose.Types.ObjectId.isValid(userId))) {
        throw new Error("Invalid userId(s) in users array")
    }

    if (!userId) {
        throw new Error("userId is required")
    }

    if (!mongoose.Types.ObjectId.isValid(userId)) {
        throw new Error("Invalid userId")
    }


    const project = await projectModel.findOne({
        _id: projectId,
        users: userId
    })

    if (!project) {
        throw new Error("User does not belong to this project")
    }

    const updatedProject = await projectModel.findOneAndUpdate({
        _id: projectId
    }, {
        $addToSet: {
            users: {
                $each: users
            }
        }
    }, {
        new: true
    }).populate('users')

    return updatedProject
}

/**
 * Loads a project the caller is actually a member of.
 *
 * The membership filter matters: without it any authenticated user could read
 * any project — including its full source tree — just by guessing an id.
 */
export const getProjectById = async ({ projectId, userId }) => {
    if (!projectId) {
        throw new Error("projectId is required")
    }

    if (!mongoose.Types.ObjectId.isValid(projectId)) {
        throw new Error("Invalid projectId")
    }

    const query = { _id: projectId };
    if (userId) {
        query.users = userId;
    }

    const project = await projectModel.findOne(query).populate('users', 'email');

    if (!project) {
        throw new Error("Project not found or access denied")
    }

    return project;
}

/**
 * Persists the WebContainer file tree edited in the browser. The frontend has
 * always called this endpoint; it simply did not exist on the server, so every
 * save returned 404 and the work was lost on refresh.
 */
export const updateFileTree = async ({ projectId, fileTree, userId }) => {
    if (!projectId) {
        throw new Error("projectId is required")
    }

    if (!mongoose.Types.ObjectId.isValid(projectId)) {
        throw new Error("Invalid projectId")
    }

    if (!fileTree || typeof fileTree !== 'object' || Array.isArray(fileTree)) {
        throw new Error("fileTree must be an object")
    }

    const project = await projectModel.findOneAndUpdate(
        { _id: projectId, users: userId },
        { fileTree },
        { new: true }
    )

    if (!project) {
        throw new Error("Project not found or access denied")
    }

    return project;
}

/** Only the owner can delete a project; collaborators cannot. */
export const deleteProject = async ({ projectId, userId }) => {
    if (!mongoose.Types.ObjectId.isValid(projectId)) {
        throw new Error("Invalid projectId")
    }

    const project = await projectModel.findOneAndDelete({
        _id: projectId,
        owner: userId
    })

    if (!project) {
        throw new Error("Project not found or you are not the owner")
    }

    // Chat history has no meaning without its project.
    await messageModel.deleteMany({ project: projectId })

    return project;
}

/** Removes a collaborator. The owner cannot be removed from their own project. */
export const removeUserFromProject = async ({ projectId, targetUserId, userId }) => {
    if (!mongoose.Types.ObjectId.isValid(projectId) || !mongoose.Types.ObjectId.isValid(targetUserId)) {
        throw new Error("Invalid id")
    }

    const project = await projectModel.findOne({ _id: projectId, owner: userId })

    if (!project) {
        throw new Error("Project not found or you are not the owner")
    }

    if (project.owner.toString() === targetUserId.toString()) {
        throw new Error("The owner cannot be removed from the project")
    }

    return await projectModel.findByIdAndUpdate(
        projectId,
        { $pull: { users: targetUserId } },
        { new: true }
    ).populate('users', 'email')
}

/* ------------------------------------------------------------- chat history */

export const saveMessage = async ({ projectId, senderId, senderEmail, message, isAi = false }) => {
    return await messageModel.create({
        project: projectId,
        senderId,
        senderEmail,
        message,
        isAi
    })
}

export const getMessages = async ({ projectId, userId, limit = 200 }) => {
    if (!mongoose.Types.ObjectId.isValid(projectId)) {
        throw new Error("Invalid projectId")
    }

    // Re-check membership so chat history is not readable by outsiders.
    const project = await projectModel.findOne({ _id: projectId, users: userId }).select('_id')

    if (!project) {
        throw new Error("Project not found or access denied")
    }

    const messages = await messageModel
        .find({ project: projectId })
        .sort({ createdAt: 1 })
        .limit(limit)
        .lean()

    // Reshaped to the { sender: { _id, email }, message } form the UI renders.
    return messages.map(m => ({
        sender: { _id: m.senderId, email: m.senderEmail },
        message: m.message,
        createdAt: m.createdAt
    }))
}

/** Used by the socket layer to authorise a room join. */
export const isProjectMember = async ({ projectId, userId }) => {
    if (!mongoose.Types.ObjectId.isValid(projectId) || !userId) return null;

    return await projectModel.findOne({ _id: projectId, users: userId }).select('_id name');
}
