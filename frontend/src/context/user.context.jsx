import React, { createContext, useState, useEffect, useCallback } from 'react';
import axios from '../config/axios';

export const UserContext = createContext();

/**
 * Holds the signed-in user.
 *
 * The user used to live in memory only, so any page refresh dropped it to null
 * and the route guard bounced a perfectly valid session back to /login. It is
 * now restored from localStorage immediately, then revalidated against the API.
 */
export const UserProvider = ({ children }) => {
    const [ user, setUserState ] = useState(() => {
        try {
            const stored = localStorage.getItem('user');
            return stored ? JSON.parse(stored) : null;
        } catch {
            return null;
        }
    });

    // True until the stored session has been checked against the server.
    const [ bootstrapping, setBootstrapping ] = useState(true);

    const setUser = useCallback((nextUser) => {
        setUserState(nextUser);

        if (nextUser) {
            localStorage.setItem('user', JSON.stringify(nextUser));
        } else {
            localStorage.removeItem('user');
        }
    }, []);

    const logout = useCallback(async () => {
        try {
            await axios.get('/users/logout');
        } catch {
            // Even if the server call fails, clear the client session.
        }
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        setUserState(null);
    }, []);

    useEffect(() => {
        const token = localStorage.getItem('token');

        if (!token) {
            setUserState(null);
            localStorage.removeItem('user');
            setBootstrapping(false);
            return;
        }

        // Confirms the token is still valid (not expired, not logged out elsewhere).
        axios.get('/users/profile')
            .then(res => setUser(res.data.user))
            .catch(() => {
                localStorage.removeItem('token');
                localStorage.removeItem('user');
                setUserState(null);
            })
            .finally(() => setBootstrapping(false));
    }, [ setUser ]);

    return (
        <UserContext.Provider value={{ user, setUser, logout, bootstrapping }}>
            {children}
        </UserContext.Provider>
    );
};
