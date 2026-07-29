import React, { useContext, useState, useEffect, useCallback } from 'react'
import { UserContext } from '../context/user.context'
import axios, { getErrorMessage } from "../config/axios"
import { useNavigate } from 'react-router-dom'


const Home = () => {

    const { user, logout } = useContext(UserContext);
    const [ isModalOpen, setIsModalOpen ] = useState(false)
    const [ projectName, setProjectName ] = useState("")
    const [ projects, setProjects ] = useState([])
    const [ loading, setLoading ] = useState(true)
    const [ error, setError ] = useState("")
    const [ creating, setCreating ] = useState(false)

    const navigate = useNavigate()

    const fetchProjects = useCallback(() => {
        setLoading(true)
        axios.get('/projects/all')
            .then((res) => {
                setProjects(res.data.projects || [])
                setError("")
            })
            .catch(err => setError(getErrorMessage(err, 'Could not load projects')))
            .finally(() => setLoading(false))
    }, [])

    useEffect(() => { fetchProjects() }, [ fetchProjects ])

    async function createProject(e) {
        e.preventDefault()

        setError("")
        setCreating(true)

        try {
            await axios.post('/projects/create', { name: projectName })

            setIsModalOpen(false)
            setProjectName("")

            // The list used to keep showing stale data because nothing refetched
            // after a successful create.
            fetchProjects()
        } catch (err) {
            setError(getErrorMessage(err, 'Could not create project'))
        } finally {
            setCreating(false)
        }
    }

    async function deleteProject(e, project) {
        e.stopPropagation() // keep the card's navigate handler from firing

        if (!window.confirm(`Delete "${project.name}"? This also deletes its chat history.`)) return

        try {
            await axios.delete(`/projects/delete/${project._id}`)
            fetchProjects()
        } catch (err) {
            setError(getErrorMessage(err, 'Could not delete project'))
        }
    }

    async function handleLogout() {
        await logout()
        navigate('/login', { replace: true })
    }

    return (
        <main className='min-h-screen bg-slate-50'>
            <header className='flex items-center justify-between px-6 py-4 bg-white border-b border-slate-200'>
                <h1 className='text-xl font-semibold'>
                    <i className="ri-robot-2-line mr-2"></i>AI SOEN
                </h1>
                <div className='flex items-center gap-4'>
                    <span className='text-sm text-slate-500'>{user?.email}</span>
                    <button
                        onClick={handleLogout}
                        className='px-3 py-1.5 text-sm rounded-md border border-slate-300 hover:bg-slate-100'>
                        <i className="ri-logout-box-r-line mr-1"></i>Logout
                    </button>
                </div>
            </header>

            <div className='p-6'>
                {error && (
                    <div className='mb-4 rounded bg-red-50 border border-red-200 text-red-700 text-sm p-3'>
                        {error}
                    </div>
                )}

                <div className="projects flex flex-wrap gap-3">
                    <button
                        onClick={() => setIsModalOpen(true)}
                        className="project p-4 border border-dashed border-slate-400 rounded-md min-w-52 hover:bg-slate-100 text-left">
                        <span className='font-medium'>New Project</span>
                        <i className="ri-add-line ml-2"></i>
                    </button>

                    {loading && <p className='p-4 text-slate-500'>Loading projects…</p>}

                    {!loading && projects.map((project) => (
                        <div key={project._id}
                            onClick={() => navigate(`/project`, { state: { project } })}
                            className="project relative flex flex-col gap-2 cursor-pointer p-4 border border-slate-300 bg-white rounded-md min-w-52 hover:bg-slate-100">
                            <h2 className='font-semibold pr-6'>{project.name}</h2>

                            <div className="flex gap-2 text-sm text-slate-600">
                                <i className="ri-user-line"></i>
                                <span>{project.users?.length ?? 0} collaborator(s)</span>
                            </div>

                            {/* Only the owner's delete call will succeed; the server enforces it. */}
                            {project.owner === user?._id && (
                                <button
                                    onClick={(e) => deleteProject(e, project)}
                                    title="Delete project"
                                    className='absolute top-2 right-2 text-slate-400 hover:text-red-600 p-1'>
                                    <i className="ri-delete-bin-line"></i>
                                </button>
                            )}
                        </div>
                    ))}
                </div>

                {!loading && projects.length === 0 && (
                    <p className='mt-6 text-slate-500'>No projects yet — create one to get started.</p>
                )}
            </div>

            {isModalOpen && (
                <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50">
                    <div className="bg-white p-6 rounded-md shadow-md w-full max-w-md">
                        <h2 className="text-xl mb-4">Create New Project</h2>
                        <form onSubmit={createProject}>
                            <div className="mb-4">
                                <label className="block text-sm font-medium text-gray-700">Project Name</label>
                                <input
                                    onChange={(e) => setProjectName(e.target.value)}
                                    value={projectName}
                                    autoFocus
                                    type="text"
                                    className="mt-1 block w-full p-2 border border-gray-300 rounded-md"
                                    required />
                            </div>
                            <div className="flex justify-end">
                                <button
                                    type="button"
                                    className="mr-2 px-4 py-2 bg-gray-200 rounded-md"
                                    onClick={() => { setIsModalOpen(false); setProjectName("") }}>
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={creating}
                                    className="px-4 py-2 bg-blue-600 text-white rounded-md disabled:opacity-50">
                                    {creating ? 'Creating…' : 'Create'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </main>
    )
}

export default Home
