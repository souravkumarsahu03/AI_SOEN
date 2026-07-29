import socket from 'socket.io-client';

let socketInstance = null;

export const initializeSocket = (projectId) => {
    // Reuse is avoided deliberately: a stale instance keeps the previous
    // project's room and listeners attached.
    if (socketInstance) {
        socketInstance.disconnect();
        socketInstance = null;
    }

    socketInstance = socket(import.meta.env.VITE_API_URL || 'http://localhost:3000', {
        auth: {
            token: localStorage.getItem('token')
        },
        query: {
            projectId
        },
        transports: [ 'websocket', 'polling' ]
    });

    return socketInstance;
}

export const receiveMessage = (eventName, cb) => {
    socketInstance?.on(eventName, cb);
}

export const sendMessage = (eventName, data) => {
    socketInstance?.emit(eventName, data);
}

/** Called on unmount so listeners do not stack up across visits. */
export const disconnectSocket = () => {
    if (socketInstance) {
        socketInstance.removeAllListeners();
        socketInstance.disconnect();
        socketInstance = null;
    }
}
