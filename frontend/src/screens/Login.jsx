import React, { useState, useContext } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios, { getErrorMessage } from "../config/axios.js";
import { UserContext } from "../context/user.context";


const Login = () => {

    const [ email, setEmail ] = useState("");
    const [ password, setPassword ] = useState("");
    const [ error, setError ] = useState("");
    const [ loading, setLoading ] = useState(false);

    const { setUser } = useContext(UserContext);

    const navigate = useNavigate();

    async function submitHandler(e) {
        e.preventDefault();

        // Errors used to go only to console.log, so a failed login looked like
        // a frozen form. They are shown in the UI now.
        setError("");
        setLoading(true);

        try {
            const res = await axios.post("/users/login", { email, password });

            localStorage.setItem("token", res.data.token);
            setUser(res.data.user);

            navigate("/", { replace: true });
        } catch (err) {
            setError(getErrorMessage(err, "Login failed"));
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="min-h-screen flex items-center justify-center bg-gray-900">
            <div className="bg-gray-800 p-8 rounded-lg shadow-lg w-full max-w-md">
                <h2 className="text-2xl font-bold text-white mb-6 text-center">Login</h2>

                {error && (
                    <div className="mb-4 rounded bg-red-500/15 border border-red-500/40 text-red-300 text-sm p-3">
                        {error}
                    </div>
                )}

                <form onSubmit={submitHandler}>
                    <div className="mb-4">
                        <label className="block text-gray-400 mb-2" htmlFor="email">Email</label>
                        <input
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            type="email"
                            id="email"
                            required
                            autoComplete="email"
                            className="w-full p-2 rounded bg-gray-700 text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            placeholder="Enter your email"
                        />
                    </div>
                    <div className="mb-6">
                        <label className="block text-gray-400 mb-2" htmlFor="password">Password</label>
                        <input
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            type="password"
                            id="password"
                            required
                            autoComplete="current-password"
                            className="w-full p-2 rounded bg-gray-700 text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            placeholder="Enter your password"
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full bg-blue-500 text-white p-2 rounded hover:bg-blue-600 transition duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {loading ? "Logging in…" : "Login"}
                    </button>
                </form>
                <p className="text-gray-400 mt-4 text-center">
                    Don't have an account?{" "}
                    <Link to="/register" className="text-blue-500 hover:underline">
                        Create one
                    </Link>
                </p>
            </div>
        </div>
    );
};

export default Login;
