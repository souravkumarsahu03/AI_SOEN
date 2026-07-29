import axios from 'axios';

const axiosInstance = axios.create({
    baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3000',
});

/**
 * The token is attached per request rather than once at module load.
 *
 * Previously the Authorization header was baked in when this module was first
 * imported — which happens before login — so it was permanently `Bearer null`
 * until a full page reload. Every authenticated call failed on first login.
 */
axiosInstance.interceptors.request.use((config) => {
    const token = localStorage.getItem('token');

    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
});

/** A rejected token means the session is gone — clear it and return to login. */
axiosInstance.interceptors.response.use(
    (response) => response,
    (error) => {
        if (error.response?.status === 401) {
            localStorage.removeItem('token');
            localStorage.removeItem('user');

            if (!window.location.pathname.startsWith('/login')) {
                window.location.href = '/login';
            }
        }
        return Promise.reject(error);
    }
);

/** Pulls a readable message out of whatever shape the API returned. */
export const getErrorMessage = (error, fallback = 'Something went wrong') => {
    const data = error?.response?.data;

    if (!data) return error?.message || fallback;
    if (typeof data === 'string') return data;
    if (data.error) return data.error;
    if (Array.isArray(data.errors)) return data.errors.map(e => e.msg || e).join(', ');

    return fallback;
};

export default axiosInstance;
