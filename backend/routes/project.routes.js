import { Router } from 'express';
import { body } from 'express-validator';
import * as projectController from '../controllers/project.controller.js';
import * as authMiddleWare from '../middleware/auth.middleware.js';

const router = Router();

router.post('/create',
    authMiddleWare.authUser,
    body('name').trim().notEmpty().withMessage('Name is required')
        .isLength({ max: 60 }).withMessage('Name must be 60 characters or fewer'),
    projectController.createProject
);

router.get('/all',
    authMiddleWare.authUser,
    projectController.getAllProject
);

router.put('/add-user',
    authMiddleWare.authUser,
    body('projectId').isString().withMessage('Project ID is required'),
    body('users').isArray({ min: 1 }).withMessage('Users must be an array of strings').bail()
        .custom((users) => users.every(user => typeof user === 'string')).withMessage('Each user must be a string'),
    projectController.addUserToProject
)

router.get('/get-project/:projectId',
    authMiddleWare.authUser,
    projectController.getProjectById
)

/**
 * The frontend has always called this endpoint on every editor blur, but it did
 * not exist — so each save returned 404 and the file tree was never persisted.
 */
router.put('/update-file-tree',
    authMiddleWare.authUser,
    body('projectId').isString().withMessage('Project ID is required'),
    body('fileTree').isObject().withMessage('fileTree must be an object'),
    projectController.updateFileTree
)

router.get('/messages/:projectId',
    authMiddleWare.authUser,
    projectController.getMessages
)

router.delete('/delete/:projectId',
    authMiddleWare.authUser,
    projectController.deleteProject
)

router.delete('/:projectId/user/:userId',
    authMiddleWare.authUser,
    projectController.removeUser
)

export default router;
