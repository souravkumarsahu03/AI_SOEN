import React, { useContext, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { UserContext } from '../context/user.context'

/**
 * Route guard.
 *
 * The previous version set `loading` to false only when a user was already
 * present, and read the user once on mount — so a valid session that was still
 * being restored got stuck on "Loading..." forever. It now waits for the
 * context to finish bootstrapping before deciding.
 */
const UserAuth = ({ children }) => {

    const { user, bootstrapping } = useContext(UserContext)
    const navigate = useNavigate()
    const token = localStorage.getItem('token')

    useEffect(() => {
        if (bootstrapping) return

        if (!token || !user) {
            navigate('/login', { replace: true })
        }
    }, [ bootstrapping, token, user, navigate ])

    if (bootstrapping) {
        return (
            <div className="h-screen w-screen flex items-center justify-center bg-gray-900 text-gray-300">
                <div className="flex flex-col items-center gap-3">
                    <i className="ri-loader-4-line text-3xl animate-spin"></i>
                    <p>Loading your session…</p>
                </div>
            </div>
        )
    }

    if (!user) return null

    return <>{children}</>
}

export default UserAuth
