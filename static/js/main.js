const socket = io();
let currentUser = null;
let currentChatUser = null;

// Auth check on load
async function checkAuth() {
    try {
        const res = await fetch('/api/check_session');
        const data = await res.json();

        if (res.ok && data.logged_in) {
            currentUser = data.user;
            initChat();
        } else {
            authScreen.classList.add('active');
        }
    } catch (e) {
        console.error("Auth check failed", e);
        authScreen.classList.add('active');
    }
}

// DOM Elements
const authScreen = document.getElementById('auth-screen');
const chatScreen = document.getElementById('chat-screen');
const loginForm = document.getElementById('login-form');
const regForm = document.getElementById('register-form');
const usersList = document.getElementById('users-list');
const messagesContainer = document.getElementById('messages-container');
const messageInput = document.getElementById('message-input');
const sendBtn = document.getElementById('send-btn');
const activeChatContainer = document.getElementById('active-chat-container');
const chatPlaceholder = document.getElementById('chat-placeholder');
const chatWithName = document.getElementById('chat-with-name');
const attachBtn = document.getElementById('attach-btn');
const attachmentMenu = document.getElementById('attachment-menu');
const fileInput = document.getElementById('file-input');
const imageInput = document.getElementById('image-input');
const userSearchInput = document.getElementById('user-search-input');

// Send Mode Elements
const sendModeMenu = document.getElementById('send-mode-menu');
const modeOptions = document.querySelectorAll('.mode-option');
const sendIcon = document.getElementById('send-icon');
const stegoDirectFileInput = document.getElementById('stego-direct-file-input');
let currentSendMode = 'standard';

// Stego Elements
const stegoOptionBtn = document.getElementById('stego-option-btn');
const stegoModal = document.getElementById('stego-modal');
const stegoSendBtn = document.getElementById('stego-send-btn');
const stegoCover = document.getElementById('stego-cover-image');
const stegoText = document.getElementById('stego-text');
const revealModal = document.getElementById('reveal-modal');
const revealedContent = document.getElementById('revealed-content');

// Image Viewer Elements
const imageViewerModal = document.getElementById('image-viewer-modal');
const viewerImg = document.getElementById('viewer-img');

// Selection State
let isSelectionMode = false;
let selectedMessages = new Set();
const selectionActionBar = document.getElementById('selection-action-bar');
const selectedCountDisplay = document.getElementById('selected-count');
const chatHeader = document.getElementById('chat-header');

// Header Dropdown Elements
const headerMenuBtn = document.getElementById('header-menu-btn');
const headerDropdown = document.getElementById('header-dropdown');
const chatHeaderInfo = document.getElementById('chat-header-info');

// Account Menu & Profile Elements
const accountMenuBtn = document.getElementById('account-menu-btn');
const accountMenu = document.getElementById('account-menu');
const menuProfile = document.getElementById('menu-profile');
const menuLogout = document.getElementById('menu-logout');
const profileModal = document.getElementById('profile-modal');
const closeButtons = document.querySelectorAll('.close-modal');

// --- Auth Functions ---

function switchAuthTab(tab) {
    const tabs = document.querySelectorAll('.tab');
    tabs.forEach(t => t.classList.remove('active'));

    if (tab === 'login') {
        tabs[0].classList.add('active');
        loginForm.classList.add('active');
        regForm.classList.remove('active');
    } else {
        tabs[1].classList.add('active');
        regForm.classList.add('active');
        loginForm.classList.remove('active');
    }
}

loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const userId = document.getElementById('login-user-id').value;
    const password = document.getElementById('login-password').value;

    const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId, password: password })
    });

    const data = await res.json();
    if (res.ok) {
        currentUser = data.user;
        initChat();
    } else {
        alert(data.error);
    }
});

regForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const userId = document.getElementById('reg-user-id').value;
    const name = document.getElementById('reg-display-name').value;
    const password = document.getElementById('reg-password').value;

    const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId, display_name: name, password: password })
    });

    if (res.ok) {
        alert('Registration successful! Please login.');
        switchAuthTab('login');
    } else {
        alert('Error: ' + (await res.json()).error);
    }
});

async function logoutFunc() {
    await fetch('/api/logout', { method: 'POST' });
    window.location.reload();
}

checkAuth();

function initChat() {
    authScreen.classList.remove('active');
    chatScreen.classList.add('active');

    document.getElementById('current-display-name').textContent = currentUser.display_name;
    document.getElementById('current-user-id-display').textContent = '@' + currentUser.user_id;

    // Reset Chat State
    currentChatUser = null;
    chatPlaceholder.style.display = 'flex';
    activeChatContainer.classList.add('hidden');
    messagesContainer.innerHTML = '';

    socket.emit('join', { user_id: currentUser.user_id });
    loadRecentChats();
}

let loadedUsers = [];

async function loadRecentChats() {
    const res = await fetch(`/api/recent_chats?current_user_id=${currentUser.user_id}`);
    const users = await res.json();
    renderUsers(users);
}

async function searchUsers(query) {
    const res = await fetch(`/api/search_users?q=${encodeURIComponent(query)}&current_user_id=${currentUser.user_id}`);
    const users = await res.json();
    renderUsers(users);
}

function renderUsers(users) {
    usersList.innerHTML = '';
    if (users.length === 0) {
        usersList.innerHTML = '<div style="padding: 20px; text-align: center; color: var(--sub-text); font-size: 0.9rem;">No users found</div>';
        return;
    }

    users.forEach(user => {
        if (user.user_id === currentUser.user_id) return;

        const el = document.createElement('div');
        el.className = 'user-item';
        el.innerHTML = `
            <div class="avatar">${user.display_name.substring(0, 2).toUpperCase()}</div>
            <div class="user-info">
                <span>${user.display_name}</span>
                <span class="sub-text">@${user.user_id}</span>
            </div>
        `;
        el.onclick = () => openChat(user);
        usersList.appendChild(el);
    });
}

// Debounce helper
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

const handleSearch = debounce((e) => {
    const query = e.target.value.trim();
    if (query) {
        searchUsers(query);
    } else {
        loadRecentChats();
    }
}, 300);

userSearchInput.addEventListener('input', handleSearch);

async function loadUsers() {
    const res = await fetch('/api/users');
    const users = await res.json();
    loadedUsers = users; // Keep this for forwarding logic if needed
}

// --- Chat Logic ---

async function openChat(user) {
    currentChatUser = user;
    chatPlaceholder.style.display = 'none';
    activeChatContainer.classList.remove('hidden');

    // Clear previous messages
    messagesContainer.innerHTML = '';

    // Check Mute Status
    const muteRes = await fetch(`/api/mute/status?user_id=${currentUser.user_id}&muted_user_id=${user.user_id}`);
    const muteData = await muteRes.json();
    const muteMenuText = document.querySelector('#header-menu-mute span') || document.getElementById('header-menu-mute');

    if (muteData.is_muted) {
        muteMenuText.innerHTML = '<i class="fas fa-volume-up"></i> Unmute';
        document.getElementById('chat-with-name').innerHTML = `${user.display_name} <i class="fas fa-volume-mute" style="font-size: 0.8rem; margin-left: 5px; color: var(--sub-text);"></i>`;
    } else {
        muteMenuText.innerHTML = '<i class="fas fa-volume-mute"></i> Mute';
        document.getElementById('chat-with-name').textContent = user.display_name;
    }

    // Load History
    const res = await fetch(`/api/history/${user.user_id}?current_user_id=${currentUser.user_id}`);
    const messages = await res.json();
    messages.forEach(appendMessage);

    // Ensure scroll to bottom after DOM update and image loads
    requestAnimationFrame(() => {
        scrollToBottom();
        setTimeout(scrollToBottom, 300);
    });
}

function appendMessage(msg) {
    const isMe = msg.sender_id === currentUser.user_id;
    const div = document.createElement('div');
    div.className = `message ${isMe ? 'sent' : 'received'}`;

    if (isSelectionMode) {
        div.classList.add('selectable');
        if (selectedMessages.has(msg.id)) div.classList.add('selected');
    }

    let contentHTML = '';
    let textForCopy = msg.content; // Used for copy option

    if (msg.is_deleted) {
        contentHTML = '<i class="fas fa-trash-alt" style="margin-right: 5px; opacity: 0.6;"></i> <i>This message was deleted</i>';
        textForCopy = '';
    } else if (msg.is_file) {
        if (msg.filename && (msg.filename.endsWith('.png') || msg.filename.endsWith('.jpg') || msg.filename.endsWith('.jpeg'))) {
            const imgPath = `/static/uploads/${msg.filename}`;
            contentHTML = `<img src="${imgPath}" class="image-msg" alt="Image" onload="scrollToBottom()">`;
        } else {
            contentHTML = `<a href="/static/uploads/${msg.filename}" target="_blank" style="color:white;"><i class="fas fa-file"></i> Download File</a>`;
        }
    } else {
        contentHTML = msg.content;
    }

    div.innerHTML = contentHTML;

    // Selection Toggle logic
    div.onclick = (e) => {
        if (isSelectionMode) {
            e.stopPropagation();
            toggleMessageSelection(msg.id);
        }
    };

    // Setup Image Interactions
    if (msg.is_file && !msg.is_deleted) {
        const imgEl = div.querySelector('img');
        if (imgEl) {
            setupImageInteractions(imgEl, msg.is_stego);
        }
    }

    // Time
    const timeSpan = document.createElement('span');
    timeSpan.className = 'msg-time';
    const date = new Date(msg.timestamp);
    timeSpan.textContent = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    div.appendChild(timeSpan);

    // Options Button
    const optionsBtn = document.createElement('div');
    optionsBtn.className = 'msg-options-btn';
    optionsBtn.innerHTML = '<i class="fas fa-ellipsis-v" style="font-size: 12px; color: var(--sub-text);"></i>';
    optionsBtn.onclick = (e) => {
        e.stopPropagation();
        showMsgOptions(e, msg, textForCopy);
    };
    div.appendChild(optionsBtn);

    div.id = `msg-${msg.id}`;
    messagesContainer.appendChild(div);
    scrollToBottom();
}

function scrollToBottom() {
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// --- Message Options Logic ---
let activeDropdown = null;

function showMsgOptions(event, msg, textForCopy) {
    // Close existing dropdown
    if (activeDropdown) activeDropdown.remove();

    const dropdown = document.createElement('div');
    dropdown.className = 'msg-dropdown';

    // Position it
    const rect = event.currentTarget.getBoundingClientRect();
    dropdown.style.top = `${rect.bottom + window.scrollY}px`;
    dropdown.style.left = `${rect.left + window.scrollX}px`;

    // Build options
    const options = [];

    if (msg.is_deleted) {
        options.push({
            icon: 'fa-eye-slash', text: 'Remove Bubble', action: () => {
                const el = document.getElementById(`msg-${msg.id}`);
                if (el) el.remove();
            }
        });
    } else {
        if (!msg.is_file) {
            options.push({ icon: 'fa-copy', text: 'Copy', action: () => copyMessage(textForCopy) });
        }
        // options.push({ icon: 'fa-share', text: 'Forward', action: () => openForwardModal(msg) });
        options.push({ icon: 'fa-info-circle', text: 'Info', action: () => showMsgInfo(msg) });
        options.push({ icon: 'fa-share-alt', text: 'Share', action: () => shareMessage(msg, textForCopy) });

        if (msg.sender_id === currentUser.user_id) {
            options.push({ icon: 'fa-trash', text: 'Delete', action: () => deleteMessage(msg.id), danger: true });
        }

        options.push({ icon: 'fa-check-square', text: 'Select', action: () => enterSelectionMode(msg.id) });
    }

    options.forEach(opt => {
        const item = document.createElement('div');
        item.className = 'msg-dropdown-option';
        if (opt.danger) item.style.color = '#ff4d4d';
        item.innerHTML = `<i class="fas ${opt.icon}"></i> ${opt.text}`;
        item.onclick = (e) => {
            e.stopPropagation();
            opt.action();
            dropdown.remove();
            activeDropdown = null;
        };
        dropdown.appendChild(item);
    });

    document.body.appendChild(dropdown);
    activeDropdown = dropdown;
}

// Close dropdown on outside click
document.addEventListener('click', () => {
    if (activeDropdown) {
        activeDropdown.remove();
        activeDropdown = null;
    }
});

function copyMessage(text) {
    navigator.clipboard.writeText(text).then(() => {
        alert('Copied to clipboard');
    });
}

function shareMessage(msg, text) {
    if (navigator.share) {
        navigator.share({
            title: 'Shared Message',
            text: msg.is_file ? (msg.filename) : text,
            url: msg.is_file ? `/static/uploads/${msg.filename}` : window.location.href
        }).catch(console.error);
    } else {
        alert('Share API not supported in this browser. Use copy instead.');
    }
}

function showMsgInfo(msg) {
    document.getElementById('info-time').textContent = new Date(msg.timestamp).toLocaleString();
    document.getElementById('info-status').textContent = msg.status;
    document.getElementById('info-sender').textContent = msg.sender_id === currentUser.user_id ? 'You' : msg.sender_id;
    document.getElementById('info-modal').style.display = 'flex';
}

// --- Selection Mode Logic ---

function enterSelectionMode(initialMsgId = null) {
    isSelectionMode = true;
    selectedMessages.clear();
    selectionActionBar.classList.remove('hidden');
    chatHeader.classList.add('hidden');

    document.querySelectorAll('.message').forEach(el => {
        el.classList.add('selectable');
    });

    if (initialMsgId) toggleMessageSelection(initialMsgId);
}

function exitSelectionMode() {
    isSelectionMode = false;
    selectedMessages.clear();
    selectionActionBar.classList.add('hidden');
    chatHeader.classList.remove('hidden');

    document.querySelectorAll('.message').forEach(el => {
        el.classList.remove('selectable');
        el.classList.remove('selected');
    });
}

function toggleMessageSelection(msgId) {
    const msgEl = document.getElementById(`msg-${msgId}`);
    if (!msgEl) return;

    if (selectedMessages.has(msgId)) {
        selectedMessages.delete(msgId);
        msgEl.classList.remove('selected');
    } else {
        selectedMessages.add(msgId);
        msgEl.classList.add('selected');
    }

    selectedCountDisplay.textContent = selectedMessages.size;
}

document.getElementById('cancel-selection-btn').onclick = exitSelectionMode;

document.getElementById('bulk-delete-btn').onclick = () => {
    if (selectedMessages.size === 0) return;
    if (confirm(`Delete ${selectedMessages.size} selected messages?`)) {
        selectedMessages.forEach(msgId => {
            socket.emit('delete_message', { msg_id: msgId, user_id: currentUser.user_id });
        });
        exitSelectionMode();
    }
};





document.getElementById('bulk-forward-btn').onclick = () => {
    if (selectedMessages.size === 0) return;
    // We'll need a different approach for bulk forward. 
    // Let's modify openForwardModal to handle bulk.
    openForwardModal(null, Array.from(selectedMessages));
};

let messageToForward = null;
let bulkForwardIds = null;
const forwardModal = document.getElementById('forward-modal');
const forwardUsersList = document.getElementById('forward-users-list');
const forwardSearchInput = document.getElementById('forward-search-input');

async function openForwardModal(msg, bulkIds = null) {
    messageToForward = msg;
    bulkForwardIds = bulkIds;
    forwardSearchInput.value = '';

    // Initial load: show only users with existing chat history
    const res = await fetch(`/api/recent_chats?current_user_id=${currentUser.user_id}`);
    const recentUsers = await res.json();
    renderForwardUsers(recentUsers);

    forwardModal.style.display = 'flex';
}

function renderForwardUsers(users) {
    forwardUsersList.innerHTML = '';

    if (users.length === 0) {
        forwardUsersList.innerHTML = '<div style="padding: 10px; text-align: center; color: var(--sub-text);">No users found</div>';
        return;
    }

    users.forEach(user => {
        if (user.user_id === currentUser.user_id) return;

        const el = document.createElement('div');
        el.className = 'user-item';
        el.innerHTML = `
            <div class="avatar">${user.display_name.substring(0, 2).toUpperCase()}</div>
            <div class="user-info">
                <span>${user.display_name}</span>
            </div>
            <button class="btn-primary" style="padding: 5px 10px; font-size: 0.8rem;">Send</button>
        `;
        el.querySelector('button').onclick = async () => {
            if (bulkForwardIds) {
                // Bulk Forward logic: we need to find the messages by ID to get their content
                // For simplicity, let's assume we fetch them or they are in the DOM
                // Realistically, we should fetch contents or store them.
                // Here we'll iterate through the DOM to get some basic info if possible
                // or just emit the forward.
                alert(`Forwarding ${bulkForwardIds.length} messages...`);
                for (const id of bulkForwardIds) {
                    // This is a bit limited since we don't have the full message object here
                    // In a real app, you'd fetch message details by ID.
                    // For now, let's just emit a placeholder or find it in history if available.
                    // But for this task, I'll just emit what I can.
                    socket.emit('forward_message', {
                        msg_id: id,
                        receiver_id: user.user_id,
                        sender_id: currentUser.user_id
                    });
                }
                exitSelectionMode();
            } else {
                sendMessage({
                    sender_id: currentUser.user_id,
                    receiver_id: user.user_id,
                    content: msg.content,
                    is_file: msg.is_file,
                    filename: msg.filename,
                    is_stego: false
                });
            }
            alert('Forwarded to ' + user.display_name);
            forwardModal.style.display = 'none';
        };
        forwardUsersList.appendChild(el);
    });
}

const handleForwardSearch = debounce(async (e) => {
    const query = e.target.value.trim();
    if (query) {
        const res = await fetch(`/api/search_users?q=${encodeURIComponent(query)}&current_user_id=${currentUser.user_id}`);
        const users = await res.json();
        renderForwardUsers(users);
    } else {
        const res = await fetch(`/api/recent_chats?current_user_id=${currentUser.user_id}`);
        const recentUsers = await res.json();
        renderForwardUsers(recentUsers);
    }
}, 300);

forwardSearchInput.addEventListener('input', handleForwardSearch);

// --- Long Press and Mode Selection ---

let sendPressTimer;
sendBtn.addEventListener('mousedown', () => {
    sendPressTimer = window.setTimeout(() => {
        sendModeMenu.classList.toggle('hidden');
    }, 500); // 500ms long press
});

sendBtn.addEventListener('mouseup', () => clearTimeout(sendPressTimer));
sendBtn.addEventListener('mouseleave', () => clearTimeout(sendPressTimer));

// Touch support
sendBtn.addEventListener('touchstart', (e) => {
    sendPressTimer = window.setTimeout(() => {
        e.preventDefault(); // Prevent default click on some devices
        sendModeMenu.classList.toggle('hidden');
    }, 500);
});
sendBtn.addEventListener('touchend', () => clearTimeout(sendPressTimer));

// Mode selection
modeOptions.forEach(option => {
    option.addEventListener('click', () => {
        modeOptions.forEach(opt => opt.classList.remove('active'));
        option.classList.add('active');

        currentSendMode = option.dataset.mode;

        // Update icon
        sendIcon.className = '';
        if (currentSendMode === 'standard') sendIcon.className = 'fas fa-paper-plane';
        else if (currentSendMode === 'stego_manual') sendIcon.className = 'fas fa-user-secret';
        else if (currentSendMode === 'stego_ai') sendIcon.className = 'fas fa-wand-magic-sparkles';

        sendModeMenu.classList.add('hidden');
    });
});

// Click action based on mode
const triggerSend = async () => {
    const text = messageInput.value;
    if (!text) return;

    if (currentSendMode === 'standard') {
        sendMessage({
            sender_id: currentUser.user_id,
            receiver_id: currentChatUser.user_id,
            content: text
        });
        messageInput.value = '';
    } else if (currentSendMode === 'stego_manual') {
        stegoDirectFileInput.click();
    } else if (currentSendMode === 'stego_ai') {
        sendBtn.classList.add('loading');

        const formData = new FormData();
        formData.append('message', text);

        try {
            const res = await fetch('/api/stego_encrypt_ai', {
                method: 'POST',
                body: formData
            });
            const data = await res.json();

            if (res.ok) {
                sendMessage({
                    sender_id: currentUser.user_id,
                    receiver_id: currentChatUser.user_id,
                    is_file: true,
                    filename: data.filename,
                    is_stego: true,
                    content: "[AI Hidden Message Image]"
                });
                messageInput.value = '';
            } else {
                alert('AI Stego Error: ' + data.error);
            }
        } catch (e) {
            alert('Error connecting to server.');
        } finally {
            sendBtn.classList.remove('loading');
        }
    }
};

sendBtn.addEventListener('click', triggerSend);

// Ctrl + Enter to send
messageInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.ctrlKey) {
        e.preventDefault();
        triggerSend();
    }
});

// Handle manual stego file selection directly from input
stegoDirectFileInput.addEventListener('change', async () => {
    const file = stegoDirectFileInput.files[0];
    const text = messageInput.value;
    if (!file || !text) return;

    sendBtn.classList.add('loading');
    const formData = new FormData();
    formData.append('image', file);
    formData.append('message', text);

    try {
        const res = await fetch('/api/stego_encrypt', {
            method: 'POST',
            body: formData
        });

        const data = await res.json();
        if (res.ok) {
            sendMessage({
                sender_id: currentUser.user_id,
                receiver_id: currentChatUser.user_id,
                is_file: true,
                filename: data.filename,
                is_stego: true,
                content: "[Hidden Message Image]"
            });
            messageInput.value = '';
            stegoDirectFileInput.value = '';
        } else {
            alert('Stego Error: ' + data.error);
        }
    } catch (e) {
        alert('Error connecting to server.');
    } finally {
        sendBtn.classList.remove('loading');
    }
});

function sendMessage(payload) {
    socket.emit('send_message', payload);
}

socket.on('receive_message', (msg) => {
    if (currentChatUser && (msg.sender_id === currentChatUser.user_id || msg.receiver_id === currentChatUser.user_id)) {
        appendMessage(msg);
    }
});

socket.on('message_sent', (msg) => {
    if (currentChatUser && (msg.sender_id === currentChatUser.user_id || msg.receiver_id === currentChatUser.user_id)) {
        appendMessage(msg);
    }
});

socket.on('message_deleted', (data) => {
    const msgEl = document.getElementById(`msg-${data.msg_id}`);
    if (msgEl) {
        msgEl.innerHTML = '<i class="fas fa-trash-alt" style="margin-right: 5px; opacity: 0.6;"></i> <i>This message was deleted</i>';
        // We might need to refresh the options button or just keep it there
        // Actually, the options button was already there or we can re-add it if needed.
        // But since we want to be able to delete the bubble, we should make sure it has the btn.
        if (!msgEl.querySelector('.msg-options-btn')) {
            const btn = document.createElement('div');
            btn.className = 'msg-options-btn';
            btn.innerHTML = '<i class="fas fa-ellipsis-v" style="font-size: 12px; color: var(--sub-text);"></i>';
            msgEl.appendChild(btn);
        }
    }
});

function deleteMessage(msgId) {
    if (confirm('Delete this message?')) {
        socket.emit('delete_message', { msg_id: msgId, user_id: currentUser.user_id });
    }
}

// --- Attachments & Steganography ---

attachBtn.addEventListener('click', () => {
    attachmentMenu.classList.toggle('hidden');
});

stegoOptionBtn.addEventListener('click', () => {
    attachmentMenu.classList.add('hidden');
    stegoModal.style.display = 'flex';
});

stegoSendBtn.addEventListener('click', async () => {
    const file = stegoCover.files[0];
    const text = stegoText.value;

    if (!file || !text) return alert('Please provide both image and text.');

    const formData = new FormData();
    formData.append('image', file);
    formData.append('message', text);

    // Upload and processing
    const res = await fetch('/api/stego_encrypt', {
        method: 'POST',
        body: formData
    });

    const data = await res.json();
    if (res.ok) {
        sendMessage({
            sender_id: currentUser.user_id,
            receiver_id: currentChatUser.user_id,
            is_file: true,
            filename: data.filename,
            is_stego: true,
            content: "[Hidden Message Image]"
        });
        stegoModal.style.display = 'none';
        stegoCover.value = '';
        stegoText.value = '';
    } else {
        alert('Stego Error: ' + data.error);
    }
});

// Normal Image Upload
document.querySelector('label[for="image-input"]').addEventListener('click', () => {
    attachmentMenu.classList.add('hidden');
});
imageInput.addEventListener('change', async () => {
    const file = imageInput.files[0];
    if (file) uploadAndSend(file);
});

async function uploadAndSend(file) {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch('/api/upload', { method: 'POST', body: formData });
    const data = await res.json();

    if (res.ok) {
        sendMessage({
            sender_id: currentUser.user_id,
            receiver_id: currentChatUser.user_id,
            is_file: true,
            filename: data.filename,
            content: file.name
        });
    }
}

// --- Long Press Logic for Steganography & Image Viewer ---

function setupImageInteractions(imgElement, isStego) {
    // View Image on Click
    imgElement.addEventListener('click', (e) => {
        viewerImg.src = imgElement.src;
        viewerImg.dataset.isStego = isStego;
        imageViewerModal.style.display = 'flex';
    });
}

let viewerPressTimer;

// Handle long press on the full screen viewer image
viewerImg.addEventListener('mousedown', () => {
    const isStego = viewerImg.dataset.isStego;
    if (isStego === 'true' || isStego === '1') {
        viewerPressTimer = window.setTimeout(() => {
            revealMessage(viewerImg.src);
        }, 800);
    }
});

viewerImg.addEventListener('mouseup', () => clearTimeout(viewerPressTimer));
viewerImg.addEventListener('mouseleave', () => clearTimeout(viewerPressTimer));

viewerImg.addEventListener('touchstart', (e) => {
    const isStego = viewerImg.dataset.isStego;
    if (isStego === 'true' || isStego === '1') {
        viewerPressTimer = window.setTimeout(() => {
            revealMessage(viewerImg.src);
        }, 800);
    }
});

viewerImg.addEventListener('touchend', () => clearTimeout(viewerPressTimer));

async function revealMessage(src) {
    // Check if passcode is enabled for this user
    try {
        const settingsRes = await fetch(`/api/user_security_settings?user_id=${currentUser.user_id}`);
        const settingsData = await settingsRes.json();

        if (settingsRes.ok && settingsData.stego_passcode_enabled) {
            // Open passcode modal
            openPasscodeModal(src);
            return;
        }
    } catch (e) {
        console.error("Failed to check security settings", e);
    }

    performReveal(src);
}

function openPasscodeModal(src) {
    const modal = document.getElementById('passcode-modal');
    const input = document.getElementById('passcode-input');
    const submitBtn = document.getElementById('passcode-submit-btn');
    const errorDiv = document.getElementById('passcode-error');
    const toggleViewBtn = document.getElementById('toggle-passcode-view');
    const eyeIcon = document.getElementById('passcode-eye-icon');

    input.value = '';
    input.type = 'password';
    eyeIcon.className = 'fas fa-eye';
    errorDiv.style.display = 'none';
    modal.style.display = 'flex';

    toggleViewBtn.onclick = (e) => {
        e.preventDefault();
        if (input.type === 'password') {
            input.type = 'text';
            eyeIcon.className = 'fas fa-eye-slash';
        } else {
            input.type = 'password';
            eyeIcon.className = 'fas fa-eye';
        }
    };

    // Auto focus the input
    setTimeout(() => input.focus(), 100);

    const submitPasscode = async () => {
        const passcode = input.value;
        if (passcode.length < 4) {
            errorDiv.textContent = 'Enter 4 digits';
            errorDiv.style.display = 'block';
            return;
        }

        const res = await fetch('/api/verify_stego_passcode', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: currentUser.user_id, passcode: passcode })
        });

        if (res.ok) {
            modal.style.display = 'none';
            performReveal(src);
        } else {
            errorDiv.textContent = 'Incorrect Passcode';
            errorDiv.style.display = 'block';
            input.value = '';
            input.focus();
        }
    };

    submitBtn.onclick = submitPasscode;

    // Keyboard Shortcuts
    input.onkeydown = (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            submitPasscode();
        }
        if (e.key === 'Escape') {
            modal.style.display = 'none';
        }
    };
}

async function performReveal(src) {
    // Reveal hidden message logic
    const filename = src.split('/').pop();

    try {
        const res = await fetch(`/api/stego_reveal?filename=${filename}&current_user_id=${currentUser.user_id}`);
        const data = await res.json();

        if (res.ok && data.message) {
            const viewerOverlay = document.getElementById('viewer-reveal-overlay');
            if (imageViewerModal.style.display === 'flex') {
                document.getElementById('viewer-revealed-content').textContent = data.message;
                viewerOverlay.classList.remove('hidden');
            } else {
                revealedContent.textContent = data.message;
                revealModal.style.display = 'flex';
            }
        } else {
            alert(data.error || 'No hidden message found or error extracting.');
        }
    } catch (e) {
        alert('Error connecting to server.');
    }
}

// Modals
closeButtons.forEach(btn => {
    btn.onclick = function () {
        stegoModal.style.display = "none";
        revealModal.style.display = "none";
        profileModal.style.display = "none";
        forwardModal.style.display = "none";
        document.getElementById('info-modal').style.display = "none";
        document.getElementById('settings-modal').style.display = "none";
        imageViewerModal.style.display = "none";
        document.getElementById('viewer-reveal-overlay').classList.add('hidden');
    }
});

document.getElementById('viewer-reveal-overlay').onclick = (e) => {
    e.stopPropagation();
    document.getElementById('viewer-reveal-overlay').classList.add('hidden');
};

window.onclick = function (event) {
    if (event.target == stegoModal) stegoModal.style.display = "none";
    if (event.target == revealModal) revealModal.style.display = "none";
    if (event.target == profileModal) profileModal.style.display = "none";
    if (event.target == forwardModal) forwardModal.style.display = "none";
    if (event.target == document.getElementById('info-modal')) document.getElementById('info-modal').style.display = "none";
    if (event.target == document.getElementById('settings-modal')) document.getElementById('settings-modal').style.display = "none";
    if (event.target == document.getElementById('passcode-modal')) document.getElementById('passcode-modal').style.display = "none";

    // Close menus if clicked outside
    if (!event.target.closest('#account-menu-btn') && !event.target.closest('#account-menu')) {
        accountMenu.classList.add('hidden');
    }
    if (!event.target.closest('#attach-btn') && !event.target.closest('#attachment-menu')) {
        attachmentMenu.classList.add('hidden');
    }
    if (!event.target.closest('#send-btn') && !event.target.closest('#send-mode-menu')) {
        sendModeMenu.classList.add('hidden');
    }
    if (!event.target.closest('#header-menu-btn') && !event.target.closest('#header-dropdown')) {
        headerDropdown.classList.add('hidden');
    }
}

// Global Keyboard Shortcuts
window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        // Close all modals
        const modals = document.querySelectorAll('.modal');
        modals.forEach(modal => modal.style.display = 'none');

        // Hide specific overlays/menus
        const revealOverlay = document.getElementById('viewer-reveal-overlay');
        if (revealOverlay) revealOverlay.classList.add('hidden');

        if (typeof accountMenu !== 'undefined') accountMenu.classList.add('hidden');
        if (typeof attachmentMenu !== 'undefined') attachmentMenu.classList.add('hidden');
        if (typeof sendModeMenu !== 'undefined') sendModeMenu.classList.add('hidden');
        if (typeof headerDropdown !== 'undefined') headerDropdown.classList.add('hidden');

        // Exit selection mode if active
        if (isSelectionMode) exitSelectionMode();
    }
});

// --- Header Menu Logic ---
headerMenuBtn.onclick = (e) => {
    e.stopPropagation();
    headerDropdown.classList.toggle('hidden');
};

document.getElementById('header-menu-info').onclick = () => {
    headerDropdown.classList.add('hidden');
    openProfileModal(currentChatUser);
};

document.getElementById('header-menu-mute').onclick = async () => {
    headerDropdown.classList.add('hidden');
    const res = await fetch('/api/mute/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: currentUser.user_id, muted_user_id: currentChatUser.user_id })
    });
    const data = await res.json();
    if (res.ok) {
        const muteMenuText = document.querySelector('#header-menu-mute span') || document.getElementById('header-menu-mute');
        if (data.is_muted) {
            muteMenuText.innerHTML = '<i class="fas fa-volume-up"></i> Unmute';
            document.getElementById('chat-with-name').innerHTML = `${currentChatUser.display_name} <i class="fas fa-volume-mute" style="font-size: 0.8rem; margin-left: 5px; color: var(--sub-text);"></i>`;
        } else {
            muteMenuText.innerHTML = '<i class="fas fa-volume-mute"></i> Mute';
            document.getElementById('chat-with-name').textContent = currentChatUser.display_name;
        }
    }
};

document.getElementById('header-menu-select').onclick = () => {
    headerDropdown.classList.add('hidden');
    enterSelectionMode();
};

document.getElementById('header-menu-clear').onclick = () => {
    headerDropdown.classList.add('hidden');
    if (confirm('Clear all messages in this chat? This cannot be undone.')) {
        socket.emit('clear_chat', {
            current_user_id: currentUser.user_id,
            other_user_id: currentChatUser.user_id
        });
        messagesContainer.innerHTML = '';
    }
};

document.getElementById('header-menu-block').onclick = () => {
    headerDropdown.classList.add('hidden');
    alert(`Blocked ${currentChatUser.display_name}`);
};

function openProfileModal(user) {
    document.getElementById('profile-modal-name').textContent = user.display_name;
    document.getElementById('profile-modal-id').textContent = '@' + user.user_id;
    document.getElementById('profile-modal-avatar').textContent = user.display_name.substring(0, 2).toUpperCase();
    profileModal.style.display = "flex";
}

chatHeaderInfo.onclick = () => openProfileModal(currentChatUser);

// --- Account Menu Logic ---
accountMenuBtn.addEventListener('click', () => {
    accountMenu.classList.toggle('hidden');
});

menuProfile.addEventListener('click', () => {
    accountMenu.classList.add('hidden');
    document.getElementById('profile-modal-name').textContent = currentUser.display_name;
    document.getElementById('profile-modal-id').textContent = '@' + currentUser.user_id;
    document.getElementById('profile-modal-avatar').textContent = currentUser.display_name.substring(0, 2).toUpperCase();
    profileModal.style.display = "flex";
});

// --- Settings Logic ---
const menuSettings = document.getElementById('menu-settings');
const settingsModal = document.getElementById('settings-modal');
const settingsTabs = document.querySelectorAll('.settings-tab');
const settingsPanes = document.querySelectorAll('.settings-pane');

menuSettings.addEventListener('click', async () => {
    accountMenu.classList.add('hidden');

    // Populate data
    document.getElementById('settings-display-name').value = currentUser.display_name;
    document.getElementById('settings-user-id').textContent = '@' + currentUser.user_id;
    document.getElementById('settings-account-number').textContent = currentUser.id;

    settingsModal.style.display = "flex";
    await initStegoSettings();
});

// Tab Switching
settingsTabs.forEach(tab => {
    tab.addEventListener('click', () => {
        settingsTabs.forEach(t => t.classList.remove('active'));
        settingsPanes.forEach(p => p.classList.remove('active'));

        tab.classList.add('active');
        document.getElementById(tab.dataset.target).classList.add('active');
    });
});

// Save Profile
document.getElementById('settings-save-profile').addEventListener('click', async () => {
    const newName = document.getElementById('settings-display-name').value;
    if (!newName) return;

    const res = await fetch('/api/settings/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: currentUser.user_id, display_name: newName })
    });

    if (res.ok) {
        currentUser.display_name = newName;
        document.getElementById('current-display-name').textContent = newName;
        const msgEl = document.getElementById('settings-profile-msg');
        msgEl.style.display = 'block';
        setTimeout(() => msgEl.style.display = 'none', 3000);
    }
});

// Save Security
document.getElementById('settings-save-security').addEventListener('click', async () => {
    const oldPass = document.getElementById('settings-old-password').value;
    const newPass = document.getElementById('settings-new-password').value;

    if (!oldPass || !newPass) return alert('Fill in both password fields');

    const res = await fetch('/api/settings/security', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: currentUser.user_id, old_password: oldPass, new_password: newPass })
    });

    const data = await res.json();
    if (res.ok) {
        document.getElementById('settings-old-password').value = '';
        document.getElementById('settings-new-password').value = '';
        const msgEl = document.getElementById('settings-security-msg');
        msgEl.style.display = 'block';
        setTimeout(() => msgEl.style.display = 'none', 3000);
    } else {
        alert(data.error);
    }
});

// Settings Tab Logic
document.querySelectorAll('.settings-tab').forEach(tab => {
    tab.onclick = () => {
        document.querySelectorAll('.settings-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.settings-pane').forEach(p => p.classList.remove('active'));

        tab.classList.add('active');
        document.getElementById(tab.dataset.target).classList.add('active');
    };
});

// Stego Passcode Settings Logic
const stegoEnabledCheck = document.getElementById('settings-stego-enabled');
const stegoPasscodeConfig = document.getElementById('stego-passcode-config');
const saveStegoBtn = document.getElementById('settings-save-stego');
const stegoMsg = document.getElementById('settings-stego-msg');

async function saveStegoSettings() {
    if (!currentUser) return;

    const enabled = stegoEnabledCheck.checked;
    const passcode = document.getElementById('settings-stego-passcode').value;
    const oldPasscode = document.getElementById('settings-stego-old-passcode').value;

    try {
        const res = await fetch('/api/save_stego_settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                user_id: currentUser.user_id,
                enabled: enabled,
                passcode: passcode,
                old_passcode: oldPasscode
            })
        });

        const data = await res.json();
        if (res.ok) {
            document.getElementById('settings-stego-passcode').value = '';
            document.getElementById('settings-stego-old-passcode').value = '';
            stegoMsg.style.display = 'block';
            setTimeout(() => stegoMsg.style.display = 'none', 2000);
        } else {
            alert(data.error || 'Failed to save settings');
            // If it failed, we might want to revert the checkbox visually if it was an onchange?
            // But usually we just show the error.
        }
    } catch (e) {
        console.error("Save failed", e);
    }
}

async function initStegoSettings() {
    if (!currentUser) return;

    try {
        const res = await fetch(`/api/user_security_settings?user_id=${currentUser.user_id}`);
        if (res.ok) {
            const data = await res.json();
            // Force boolean conversion
            const isEnabled = data.stego_passcode_enabled === true || data.stego_passcode_enabled === 1;

            // Sync checkbox state
            stegoEnabledCheck.checked = isEnabled;

            // Sync config section visibility
            if (isEnabled) {
                stegoPasscodeConfig.classList.remove('hidden');
            } else {
                stegoPasscodeConfig.classList.add('hidden');
            }
            console.log("Stego settings initialized:", isEnabled);
        }
    } catch (e) {
        console.error("Init stego settings failed", e);
    }
}

stegoEnabledCheck.onchange = async () => {
    if (stegoEnabledCheck.checked) {
        stegoPasscodeConfig.classList.remove('hidden');
        // Do not save yet - user must enter a passcode and click "Update"
    } else {
        stegoPasscodeConfig.classList.add('hidden');
        // Immediately save to disable and CLEAR passcode in DB
        await saveStegoSettings();
    }
};

saveStegoBtn.onclick = saveStegoSettings;

// Logout Functionality
async function logoutFunc() {
    await fetch('/api/logout', { method: 'POST' });
    window.location.reload();
}

// Global Keyboard Shortcuts
window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        const modals = document.querySelectorAll('.modal');
        modals.forEach(modal => modal.style.display = 'none');
        const revealOverlay = document.getElementById('viewer-reveal-overlay');
        if (revealOverlay) revealOverlay.classList.add('hidden');
        if (typeof accountMenu !== 'undefined') accountMenu.classList.add('hidden');
        if (typeof attachmentMenu !== 'undefined') attachmentMenu.classList.add('hidden');
        if (typeof sendModeMenu !== 'undefined') sendModeMenu.classList.add('hidden');
        if (typeof headerDropdown !== 'undefined') headerDropdown.classList.add('hidden');
        if (typeof isSelectionMode !== 'undefined' && isSelectionMode) exitSelectionMode();
    }
});

// Password Visibility Toggles
document.addEventListener('click', (e) => {
    const toggleBtn = e.target.closest('.toggle-password');
    if (toggleBtn) {
        const targetId = toggleBtn.getAttribute('data-target');
        const input = document.getElementById(targetId);
        if (input) {
            if (input.type === 'password') {
                input.type = 'text';
                toggleBtn.classList.replace('fa-eye', 'fa-eye-slash');
            } else {
                input.type = 'password';
                toggleBtn.classList.replace('fa-eye-slash', 'fa-eye');
            }
        }
    }
});

// Settings Password Checkbox Toggle
document.addEventListener('change', (e) => {
    if (e.target.id === 'toggle-all-passwords') {
        const type = e.target.checked ? 'text' : 'password';
        document.getElementById('settings-old-password').type = type;
        document.getElementById('settings-new-password').type = type;
    }
});

// Logout Listeners
if (menuLogout) menuLogout.onclick = logoutFunc;
if (document.getElementById('settings-logout-btn')) document.getElementById('settings-logout-btn').onclick = logoutFunc;

// Initial Auth Check
checkAuth();
