import userModel from '../models/user.model.js';


export const createUser = async ({ email, password }) => {

    if (!email || !password) {
        throw new Error('Email and password are required');
    }

    const hashedPassword = await userModel.hashPassword(password);

    const user = await userModel.create({
        email,
        password: hashedPassword
    });

    return user;
}


export const getAllUsers = async ({ userId }) => {
    // `select` keeps internal fields out of the collaborator picker payload.
    const users = await userModel
        .find({ _id: { $ne: userId } })
        .select('_id email')
        .sort({ email: 1 });

    return users;
}
