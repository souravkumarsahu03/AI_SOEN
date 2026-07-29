import axios from 'axios';


const axiosInstance = axios.create({
    baseURL: import.meta.env.VITE_API_URL,
    headers: {
        "Authorization": `Bearer ${localStorage.getItem('token')}`
    }
})
// axiosInstance.interceptors.response.use(
//     (response) => response,
//     (error) => {
//         if (error.response && error.response.status === 401) {
//             // Token expired or invalid, redirect to login
//             localStorage.removeItem('token');
//             // window.location.href = '/login'; 
//         }
//         return Promise.reject(error);
//     }
// );

export default axiosInstance;