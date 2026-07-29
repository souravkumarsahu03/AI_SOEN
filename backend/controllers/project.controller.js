import * as projectService from '../services/project.service.js';
import { validationResult } from 'express-validator';


/**
 * `req.user` is populated by authUser and always carries a real `_id`.
 *
 * The previous implementation ran `userModel.findOne(req.user._id)` where
 * `req.user._id` was undefined — Mongoose treats `findOne(undefined)` as
 * "match anything" and returns the first document in the collection, so every
 * project was silently created for whichever user happened to be first.
 */

export const createProject = async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }

    try {
        const { name } = req.body;

        const newProject = await projectService.createProject({
            name,
            userId: req.user._id
        });

        res.status(201).json({ project: newProject });

    } catch (err) {
        console.log(err);
        res.status(400).json({ error: err.message });
    }
}

export const getAllProject = async (req, res) => {
    try {
        const allUserProjects = await projectService.getAllProjectByUserId({
            userId: req.user._id
        })

        return res.status(200).json({
            projects: allUserProjects
        })

    } catch (err) {
        console.log(err)
        res.status(400).json({ error: err.message })
    }
}

export const addUserToProject = async (req, res) => {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }

    try {
        const { projectId, users } = req.body

        const project = await projectService.addUsersToProject({
            projectId,
            users,
            userId: req.user._id
        })

        return res.status(200).json({ project })

    } catch (err) {
        console.log(err)
        res.status(400).json({ error: err.message })
    }
}

export const getProjectById = async (req, res) => {
    const { projectId } = req.params;

    try {
        const project = await projectService.getProjectById({
            projectId,
            userId: req.user._id
        });

        return res.status(200).json({ project })

    } catch (err) {
        console.log(err)
        res.status(404).json({ error: err.message })
    }
}

export const updateFileTree = async (req, res) => {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }

    try {
        const { projectId, fileTree } = req.body;

        const project = await projectService.updateFileTree({
            projectId,
            fileTree,
            userId: req.user._id
        });

        return res.status(200).json({ project })

    } catch (err) {
        console.log(err)
        res.status(400).json({ error: err.message })
    }
}

export const deleteProject = async (req, res) => {
    try {
        await projectService.deleteProject({
            projectId: req.params.projectId,
            userId: req.user._id
        });

        return res.status(200).json({ message: 'Project deleted' })

    } catch (err) {
        console.log(err)
        res.status(400).json({ error: err.message })
    }
}

export const removeUser = async (req, res) => {
    try {
        const project = await projectService.removeUserFromProject({
            projectId: req.params.projectId,
            targetUserId: req.params.userId,
            userId: req.user._id
        });

        return res.status(200).json({ project })

    } catch (err) {
        console.log(err)
        res.status(400).json({ error: err.message })
    }
}

export const getMessages = async (req, res) => {
    try {
        const messages = await projectService.getMessages({
            projectId: req.params.projectId,
            userId: req.user._id
        });

        return res.status(200).json({ messages })

    } catch (err) {
        console.log(err)
        res.status(400).json({ error: err.message })
    }
}
