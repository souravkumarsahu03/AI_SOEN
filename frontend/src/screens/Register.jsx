import React, { useState, useContext } from "react";
import { Link, useNavigate } from "react-router-dom";
import { UserContext } from "../context/user.context";
import axios, { getErrorMessage } from "../config/axios.js";


const Register = () => {

    const [ email, setEmail ] = useState("");
    const [ password, setPassword ] = useState("");
    const [ error, setError ] = useState("");
    const [ loading, setLoading ] = useState(false);

    const { setUser } = useContext(UserContext);

    const navigate = useNavigate();

    async function submitHandler(e) {
        e.preventDefault();

        setError("");

        // Matches the server-side validator, so the user gets the message
        // before a round trip.
        if (password.length < 3) {
            setError("Password must be at least 3 characters long");
            return;
        }

        setLoading(true);

        try {
            const res = await axios.post("/users/register", { email, password });

            localStorage.setItem("token", res.data.token);
            setUser(res.data.user);

            navigate("/", { replace: true });
        } catch (err) {
            setError(getErrorMessage(err, "Registration failed"));
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="min-h-screen flex items-center justify-center bg-gray-900">
            <div className="bg-gray-800 p-8 rounded-lg shadow-lg w-full max-w-md">
                <h2 className="text-2xl font-bold text-white mb-6 text-center">Register</h2>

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
                            autoComplete="new-password"
                            className="w-full p-2 rounded bg-gray-700 text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            placeholder="Enter your password"
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full bg-blue-500 text-white p-2 rounded hover:bg-blue-600 transition duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {loading ? "Creating account…" : "Register"}
                    </button>
                </form>
                <p className="text-gray-400 mt-4 text-center">
                    Already have an account?{" "}
                    <Link to="/login" className="text-blue-500 hover:underline">
                        Login to account
                    </Link>
                </p>
            </div>
        </div>
    );
};

export default Register;
