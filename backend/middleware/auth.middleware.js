import jwt from "jsonwebtoken";
import redisClient from "../services/redis.service.js";



export const authUser = async (req, res, next) => {
    try{
        const token = req.cookies.token || req.headers.authorization.split(' ')[ 1 ];

        if (!token) {
            return res.status(401).send({ error: 'Unauthorized User' });
        }

        let isBlackListed = false;

        try {
            isBlackListed = Boolean(await redisClient.get(token));
        } catch (redisError) {
            console.warn('Redis check skipped:', redisError.message);
        }

        if (isBlackListed) {
            res.cookie('token', '');
            return res.status(401).send({ error: 'Unauthorized User' });
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = decoded;
        next();
    } catch (error){

        console.log(error);
        res.status(401).send({ error: 'Unauthorized User' });
    }
}