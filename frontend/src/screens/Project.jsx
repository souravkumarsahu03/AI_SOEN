import React, { useState, useEffect, useContext, useRef, useCallback } from 'react'
import { UserContext } from '../context/user.context'
import { useNavigate, useLocation } from 'react-router-dom'
import axios, { getErrorMessage } from '../config/axios'
import { initializeSocket, receiveMessage, sendMessage, disconnectSocket } from '../config/socket'
import Markdown from 'markdown-to-jsx'
import hljs from 'highlight.js'
import { getWebContainer } from '../config/webContainer'


function SyntaxHighlightedCode(props) {
    const ref = useRef(null)

    React.useEffect(() => {
        if (ref.current && props.className?.includes('lang-') && window.hljs) {
            window.hljs.highlightElement(ref.current)
            // hljs won't reprocess the element unless this attribute is removed
            ref.current.removeAttribute('data-highlighted')
        }
    }, [ props.className, props.children ])

    return <code {...props} ref={ref} />
}

const EXTENSION_LANGUAGES = {
    js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
    ts: 'typescript', tsx: 'typescript',
    json: 'json', html: 'xml', css: 'css', scss: 'scss',
    md: 'markdown', yml: 'yaml', yaml: 'yaml', sh: 'bash'
}

const escapeHtml = (value) => String(value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * highlight.js v11 removed the old `highlight(language, code)` argument order
 * that this project was using, so every render threw and the editor stayed
 * blank. The current signature is `highlight(code, { language })`.
 */
function highlightCode(code, filename) {
    const extension = filename?.split('.').pop()?.toLowerCase()
    const language = EXTENSION_LANGUAGES[ extension ] || 'plaintext'

    try {
        return hljs.highlight(String(code ?? ''), { language, ignoreIllegals: true }).value
    } catch {
        return escapeHtml(code ?? '')
    }
}

/** AI replies are JSON strings; a malformed one must not blank the whole chat. */
function parseAiMessage(raw) {
    if (raw && typeof raw === 'object') return raw

    try {
        const parsed = JSON.parse(raw)
        return (parsed && typeof parsed === 'object') ? parsed : { text: String(raw) }
    } catch {
        return { text: String(raw ?? '') }
    }
}


const Project = () => {

    const location = useLocation()
    const navigate = useNavigate()
    const { user } = useContext(UserContext)

    // Reached by a direct URL visit or a refresh there is no router state, and
    // reading `location.state.project` blindly threw a blank white screen.
    const initialProject = location.state?.project ?? null

    const [ isSidePanelOpen, setIsSidePanelOpen ] = useState(false)
    const [ isModalOpen, setIsModalOpen ] = useState(false)
    const [ selectedUserId, setSelectedUserId ] = useState(new Set())
    const [ project, setProject ] = useState(initialProject)
    const [ message, setMessage ] = useState('')
    const [ users, setUsers ] = useState([])
    const [ messages, setMessages ] = useState([])
    const [ fileTree, setFileTree ] = useState({})
    const [ currentFile, setCurrentFile ] = useState(null)
    const [ openFiles, setOpenFiles ] = useState([])
    const [ webContainer, setWebContainer ] = useState(null)
    const [ iframeUrl, setIframeUrl ] = useState(null)
    const [ runProcess, setRunProcess ] = useState(null)
    const [ isRunning, setIsRunning ] = useState(false)
    const [ terminal, setTerminal ] = useState([])
    const [ aiTyping, setAiTyping ] = useState(false)
    const [ error, setError ] = useState('')
    const [ saveState, setSaveState ] = useState('idle') // idle | saving | saved | error

    const messageBox = useRef(null)

    /**
     * Mirrors of state for use inside socket callbacks. Those callbacks are
     * registered once on mount and would otherwise close over the initial
     * values forever — which is why `webContainer?.mount()` never ran: the
     * listener always saw the boot-time `null`.
     */
    const webContainerRef = useRef(null)
    const fileTreeRef = useRef({})
    const projectIdRef = useRef(initialProject?._id)

    useEffect(() => { webContainerRef.current = webContainer }, [ webContainer ])
    useEffect(() => { fileTreeRef.current = fileTree }, [ fileTree ])

    const appendTerminal = useCallback((line) => {
        setTerminal(prev => [ ...prev.slice(-400), line ])
    }, [])

    const saveFileTree = useCallback(async (ft) => {
        if (!projectIdRef.current) return

        setSaveState('saving')
        try {
            await axios.put('/projects/update-file-tree', {
                projectId: projectIdRef.current,
                fileTree: ft
            })
            setSaveState('saved')
            setTimeout(() => setSaveState('idle'), 1500)
        } catch (err) {
            setSaveState('error')
            setError(getErrorMessage(err, 'Could not save files'))
        }
    }, [])

    useEffect(() => {
        if (!initialProject?._id) {
            navigate('/', { replace: true })
            return
        }

        const projectId = initialProject._id
        projectIdRef.current = projectId

        const socket = initializeSocket(projectId)

        socket.on('connect_error', (err) => {
            setError(`Realtime connection failed: ${err.message}`)
        })

        if (!webContainerRef.current) {
            getWebContainer()
                .then(container => {
                    webContainerRef.current = container
                    setWebContainer(container)
                    appendTerminal('WebContainer ready.')
                })
                .catch(err => {
                    // Boot needs cross-origin isolation; it also fails on some browsers.
                    appendTerminal(`WebContainer unavailable: ${err.message}`)
                })
        }

        receiveMessage('ai-typing', ({ typing }) => setAiTyping(Boolean(typing)))

        receiveMessage('project-message', data => {
            if (data.sender._id === 'ai') {
                const parsed = parseAiMessage(data.message)

                if (parsed.fileTree && Object.keys(parsed.fileTree).length) {
                    // Read through the ref so this always uses the live container.
                    webContainerRef.current?.mount(parsed.fileTree).catch(() => { })

                    const merged = { ...fileTreeRef.current, ...parsed.fileTree }
                    fileTreeRef.current = merged
                    setFileTree(merged)
                    saveFileTree(merged)
                }
            }

            setMessages(prev => [ ...prev, data ])
        })

        axios.get(`/projects/get-project/${projectId}`)
            .then(res => {
                setProject(res.data.project)
                const ft = res.data.project.fileTree || {}
                fileTreeRef.current = ft
                setFileTree(ft)
            })
            .catch(err => setError(getErrorMessage(err, 'Could not load project')))

        // Chat history now survives refreshes and is visible to users who join later.
        axios.get(`/projects/messages/${projectId}`)
            .then(res => setMessages(res.data.messages || []))
            .catch(() => { })

        axios.get('/users/all')
            .then(res => setUsers(res.data.users || []))
            .catch(() => { })

        return () => disconnectSocket()
    }, [ initialProject, navigate, appendTerminal, saveFileTree ])

    // Keeps the newest message in view — scrollToBottom previously existed but
    // was never actually called.
    useEffect(() => {
        if (messageBox.current) {
            messageBox.current.scrollTop = messageBox.current.scrollHeight
        }
    }, [ messages, aiTyping ])

    const handleUserClick = (id) => {
        setSelectedUserId(prev => {
            const next = new Set(prev)
            next.has(id) ? next.delete(id) : next.add(id)
            return next
        })
    }

    async function addCollaborators() {
        try {
            const res = await axios.put("/projects/add-user", {
                projectId: project._id,
                users: Array.from(selectedUserId)
            })
            setProject(res.data.project)
            setSelectedUserId(new Set())
            setIsModalOpen(false)
        } catch (err) {
            setError(getErrorMessage(err, 'Could not add collaborators'))
        }
    }

    const send = () => {
        const text = message.trim()
        if (!text) return

        sendMessage('project-message', { message: text, sender: user })

        // Echo locally: the server broadcasts to everyone *except* the sender.
        setMessages(prev => [ ...prev, { sender: user, message: text } ])
        setMessage("")
    }

    function WriteAiMessage(raw) {
        const messageObject = parseAiMessage(raw)

        return (
            <div className='overflow-auto bg-slate-950 text-white rounded-sm p-2'>
                <Markdown
                    options={{ overrides: { code: SyntaxHighlightedCode } }}>
                    {String(messageObject.text ?? '')}
                </Markdown>
            </div>
        )
    }

    async function runProject() {
        setError('')

        if (!webContainer) {
            setError('WebContainer is not ready yet. Give it a moment and try again.')
            return
        }

        if (!Object.keys(fileTree).length) {
            setError('No files to run yet — ask the AI to generate a project first.')
            return
        }

        if (!fileTree[ 'package.json' ]) {
            setError('package.json is missing, so npm cannot install or start anything.')
            return
        }

        setIsRunning(true)

        try {
            await webContainer.mount(fileTree)

            appendTerminal('$ npm install')
            const installProcess = await webContainer.spawn("npm", [ "install" ])
            installProcess.output.pipeTo(new WritableStream({
                write: (chunk) => appendTerminal(chunk)
            }))

            // Waiting for install to finish stops `npm start` racing missing deps.
            const installExit = await installProcess.exit
            if (installExit !== 0) {
                setError(`npm install failed with exit code ${installExit}`)
                setIsRunning(false)
                return
            }

            if (runProcess) {
                runProcess.kill()
            }

            appendTerminal('$ npm start')
            const tempRunProcess = await webContainer.spawn("npm", [ "start" ])
            tempRunProcess.output.pipeTo(new WritableStream({
                write: (chunk) => appendTerminal(chunk)
            }))

            setRunProcess(tempRunProcess)

            webContainer.on('server-ready', (port, url) => {
                appendTerminal(`Server ready on port ${port}`)
                setIframeUrl(url)
            })
        } catch (err) {
            setError(`Run failed: ${err.message}`)
            setIsRunning(false)
        }
    }

    function stopProject() {
        runProcess?.kill()
        setRunProcess(null)
        setIsRunning(false)
        setIframeUrl(null)
        appendTerminal('Process stopped.')
    }

    function closeFile(e, file) {
        e.stopPropagation()
        const remaining = openFiles.filter(f => f !== file)
        setOpenFiles(remaining)
        if (currentFile === file) setCurrentFile(remaining[ remaining.length - 1 ] ?? null)
    }

    if (!initialProject) return null

    return (
        <main className='h-screen w-screen flex'>
            <section className="left relative flex flex-col h-screen min-w-96 bg-slate-300">
                <header className='flex justify-between items-center p-2 px-4 w-full bg-slate-100 absolute z-10 top-0'>
                    <button className='flex gap-2 items-center' onClick={() => setIsModalOpen(true)}>
                        <i className="ri-add-fill"></i>
                        <p>Add collaborator</p>
                    </button>
                    <div className='flex items-center gap-1'>
                        <button onClick={() => navigate('/')} title="Back to projects" className='p-2'>
                            <i className="ri-home-4-line"></i>
                        </button>
                        <button onClick={() => setIsSidePanelOpen(!isSidePanelOpen)} className='p-2'>
                            <i className="ri-group-fill"></i>
                        </button>
                    </div>
                </header>

                <div className="conversation-area pt-14 pb-10 flex-grow flex flex-col h-full relative">
                    <div
                        ref={messageBox}
                        className="message-box p-1 flex-grow flex flex-col gap-1 overflow-auto max-h-full scrollbar-hide">
                        {messages.map((msg, index) => (
                            <div
                                key={index}
                                className={`${msg.sender._id === 'ai' ? 'max-w-80' : 'max-w-52'} ${msg.sender._id === user?._id?.toString() ? 'ml-auto' : ''} message flex flex-col p-2 bg-slate-50 w-fit rounded-md`}>
                                <small className='opacity-65 text-xs'>{msg.sender.email}</small>
                                <div className='text-sm'>
                                    {msg.sender._id === 'ai'
                                        ? WriteAiMessage(msg.message)
                                        : <p className='whitespace-pre-wrap break-words'>{msg.message}</p>}
                                </div>
                            </div>
                        ))}

                        {aiTyping && (
                            <div className='message max-w-52 flex flex-col p-2 bg-slate-50 w-fit rounded-md'>
                                <small className='opacity-65 text-xs'>AI</small>
                                <p className='text-sm italic text-slate-500'>thinking…</p>
                            </div>
                        )}
                    </div>

                    <div className="inputField w-full flex absolute bottom-0">
                        <input
                            value={message}
                            onChange={(e) => setMessage(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') { e.preventDefault(); send(); }
                            }}
                            className='p-2 px-4 border-none outline-none flex-grow'
                            type="text"
                            placeholder='Message the team, or @ai to generate code' />
                        <button onClick={send} className='px-5 bg-slate-950 text-white'>
                            <i className="ri-send-plane-fill"></i>
                        </button>
                    </div>
                </div>

                <div className={`sidePanel w-full h-full flex flex-col gap-2 bg-slate-50 absolute transition-all ${isSidePanelOpen ? 'translate-x-0' : '-translate-x-full'} top-0`}>
                    <header className='flex justify-between items-center px-4 p-2 bg-slate-200'>
                        <h1 className='font-semibold text-lg'>Collaborators</h1>
                        <button onClick={() => setIsSidePanelOpen(!isSidePanelOpen)} className='p-2'>
                            <i className="ri-close-fill"></i>
                        </button>
                    </header>
                    <div className="users flex flex-col gap-2">
                        {project?.users?.map(member => (
                            <div key={member._id} className="user p-2 flex gap-2 items-center">
                                <div className='aspect-square relative rounded-full w-fit h-fit flex items-center justify-center p-5 text-white bg-slate-600'>
                                    <i className="ri-user-fill absolute"></i>
                                </div>
                                <h1 className='font-semibold text-lg'>{member.email}</h1>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            <section className="right bg-red-50 flex-grow h-full flex">

                <div className="explorer h-full max-w-64 min-w-52 bg-slate-200 overflow-auto">
                    <p className='px-4 py-2 text-xs uppercase tracking-wide text-slate-500'>Files</p>
                    <div className="file-tree w-full">
                        {Object.keys(fileTree).length === 0 && (
                            <p className='px-4 py-2 text-sm text-slate-500'>
                                No files yet. Try <code>@ai create an express server</code>
                            </p>
                        )}
                        {Object.keys(fileTree).map((file) => (
                            <button
                                key={file}
                                onClick={() => {
                                    setCurrentFile(file)
                                    setOpenFiles(prev => [ ...new Set([ ...prev, file ]) ])
                                }}
                                className="tree-element cursor-pointer p-2 px-4 flex items-center gap-2 bg-slate-300 w-full hover:bg-slate-400">
                                <i className="ri-file-code-line"></i>
                                <p className='font-medium truncate'>{file}</p>
                            </button>
                        ))}
                    </div>
                </div>

                <div className="code-editor flex flex-col flex-grow h-full shrink">
                    <div className="top flex justify-between w-full bg-slate-100">
                        <div className="files flex overflow-auto">
                            {openFiles.map((file) => (
                                <button
                                    key={file}
                                    onClick={() => setCurrentFile(file)}
                                    className={`open-file cursor-pointer p-2 px-4 flex items-center w-fit gap-2 ${currentFile === file ? 'bg-slate-400' : 'bg-slate-300'}`}>
                                    <p className='font-medium'>{file}</p>
                                    <i onClick={(e) => closeFile(e, file)} className="ri-close-line hover:text-red-600"></i>
                                </button>
                            ))}
                        </div>

                        <div className="actions flex gap-2 items-center px-2">
                            {saveState === 'saving' && <span className='text-xs text-slate-500'>saving…</span>}
                            {saveState === 'saved' && <span className='text-xs text-green-600'>saved</span>}

                            <button
                                onClick={runProject}
                                disabled={isRunning}
                                className='p-2 px-4 bg-slate-900 text-white disabled:opacity-50'>
                                <i className="ri-play-fill mr-1"></i>Run
                            </button>
                            {isRunning && (
                                <button onClick={stopProject} className='p-2 px-4 bg-red-700 text-white'>
                                    <i className="ri-stop-fill mr-1"></i>Stop
                                </button>
                            )}
                        </div>
                    </div>

                    {error && (
                        <div className='bg-red-100 border-b border-red-300 text-red-800 text-sm px-4 py-2 flex justify-between'>
                            <span>{error}</span>
                            <button onClick={() => setError('')}><i className="ri-close-line"></i></button>
                        </div>
                    )}

                    <div className="bottom flex flex-grow max-w-full shrink overflow-auto">
                        {fileTree[ currentFile ] && (
                            <div className="code-editor-area h-full overflow-auto flex-grow bg-slate-50">
                                <pre className="hljs h-full">
                                    <code
                                        className="hljs h-full outline-none"
                                        contentEditable
                                        suppressContentEditableWarning
                                        onBlur={(e) => {
                                            const updatedContent = e.target.innerText;
                                            const ft = {
                                                ...fileTree,
                                                [ currentFile ]: { file: { contents: updatedContent } }
                                            }
                                            setFileTree(ft)
                                            saveFileTree(ft)
                                        }}
                                        dangerouslySetInnerHTML={{
                                            __html: highlightCode(fileTree[ currentFile ]?.file?.contents, currentFile)
                                        }}
                                        style={{
                                            whiteSpace: 'pre-wrap',
                                            paddingBottom: '25rem',
                                            counterSet: 'line-numbering',
                                        }}
                                    />
                                </pre>
                            </div>
                        )}
                    </div>

                    {terminal.length > 0 && (
                        <div className='terminal h-40 bg-slate-950 text-green-300 text-xs font-mono overflow-auto p-2 shrink-0'>
                            {terminal.map((line, i) => (
                                <pre key={i} className='whitespace-pre-wrap'>{line}</pre>
                            ))}
                        </div>
                    )}
                </div>

                {iframeUrl && webContainer && (
                    <div className="flex min-w-96 flex-col h-full">
                        <div className="address-bar">
                            <input
                                type="text"
                                onChange={(e) => setIframeUrl(e.target.value)}
                                value={iframeUrl}
                                className="w-full p-2 px-4 bg-slate-200" />
                        </div>
                        <iframe src={iframeUrl} className="w-full h-full" title="preview"></iframe>
                    </div>
                )}
            </section>

            {isModalOpen && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center">
                    <div className="bg-white p-4 rounded-md w-96 max-w-full relative">
                        <header className='flex justify-between items-center mb-4'>
                            <h2 className='text-xl font-semibold'>Select User</h2>
                            <button onClick={() => setIsModalOpen(false)} className='p-2'>
                                <i className="ri-close-fill"></i>
                            </button>
                        </header>
                        <div className="users-list flex flex-col gap-2 mb-16 max-h-96 overflow-auto">
                            {users.length === 0 && <p className='text-slate-500 text-sm'>No other users registered yet.</p>}
                            {users.map(candidate => (
                                <div
                                    key={candidate._id}
                                    className={`user cursor-pointer hover:bg-slate-200 ${selectedUserId.has(candidate._id) ? 'bg-slate-200' : ''} p-2 flex gap-2 items-center`}
                                    onClick={() => handleUserClick(candidate._id)}>
                                    <div className='aspect-square relative rounded-full w-fit h-fit flex items-center justify-center p-5 text-white bg-slate-600'>
                                        <i className="ri-user-fill absolute"></i>
                                    </div>
                                    <h1 className='font-semibold text-lg'>{candidate.email}</h1>
                                </div>
                            ))}
                        </div>
                        <button
                            onClick={addCollaborators}
                            disabled={selectedUserId.size === 0}
                            className='absolute bottom-4 left-1/2 transform -translate-x-1/2 px-4 py-2 bg-blue-600 text-white rounded-md disabled:opacity-50'>
                            Add Collaborators
                        </button>
                    </div>
                </div>
            )}
        </main>
    )
}

export default Project
