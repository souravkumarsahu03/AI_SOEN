import userModel from '../models/user.model.js';
import * as userService from '../services/user.service.js';
import { validationResult } from 'express-validator';
import { blacklistToken } from '../services/cache.service.js';
import { extractToken } from '../middleware/auth.middleware.js';


export const createUserController = async (req, res) => {

    const errors = validationResult(req);

    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }

    try {
        const user = await userService.createUser(req.body);

        const token = user.generateJWT();

        delete user._doc.password;

        res.status(201).json({ user, token });
    } catch (error) {
        // 11000 is MongoDB's duplicate-key code — here it means the email is taken.
        const message = error.code === 11000
            ? 'An account with this email already exists'
            : error.message;

        res.status(400).json({ error: message });
    }
}

export const loginController = async (req, res) => {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }

    try {
        const { email, password } = req.body;

        const user = await userModel.findOne({ email }).select('+password');

        if (!user) {
            return res.status(401).json({ error: 'Invalid credentials' })
        }

        const isMatch = await user.isValidPassword(password);

        if (!isMatch) {
            return res.status(401).json({ error: 'Invalid credentials' })
        }

        const token = user.generateJWT();

        delete user._doc.password;

        res.status(200).json({ user, token });

    } catch (err) {
        console.log(err);
        res.status(400).json({ error: err.message });
    }
}

export const profileController = async (req, res) => {
    res.status(200).json({ user: req.user });
}

export const logoutController = async (req, res) => {
    try {
        const token = req.token || extractToken(req);

        if (token) {
            // Backed by MongoDB (or Redis when configured) — see cache.service.js.
            await blacklistToken(token);
        }

        res.clearCookie('token');

        res.status(200).json({ message: 'Logged out successfully' });

    } catch (err) {
        console.log(err);
        res.status(400).json({ error: err.message });
    }
}

export const getAllUsersController = async (req, res) => {
    try {
        const allUsers = await userService.getAllUsers({ userId: req.user._id });

        return res.status(200).json({ users: allUsers })

    } catch (err) {
        console.log(err)
        res.status(400).json({ error: err.message })
    }
}
