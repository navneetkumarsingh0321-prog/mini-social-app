let allPosts = [];
let activeView = "home";
let currentChatPartner = null;

function getActiveUserName() {
    return localStorage.getItem("name") || "";
}

function getActiveUserEmail() {
    return localStorage.getItem("email") || "";
}

function getActiveProfilePic() {
    return localStorage.getItem("profilePic") || "";
}

function getAvatarHtml(user, size = "small") {
    const name = user?.name || user?.user_name || user?.username || "U";
    const initials = name.trim().charAt(0).toUpperCase();
    const bgColors = ["#1877f2", "#0ea5e9", "#8b5cf6", "#14b8a6", "#f59e0b", "#ef4444"];
    const bg = bgColors[(name.length + initials.charCodeAt(0)) % bgColors.length];

    if (user?.profile_pic) {
        return `<img src="${user.profile_pic}" class="avatar avatar-${size}" alt="${name} avatar">`;
    }

    return `<div class="avatar avatar-${size} avatar-fallback" style="background:${bg};">${initials}</div>`;
}

function setActiveView(view) {
    activeView = view;
    document.querySelectorAll(".nav-link").forEach((btn) => btn.classList.toggle("active", btn.dataset.view === view));
    document.getElementById("homeSection").style.display = view === "home" ? "block" : "none";
    document.getElementById("profileSection").style.display = view === "profile" ? "block" : "none";
    document.getElementById("searchSection").style.display = view === "search" ? "block" : "none";
    document.getElementById("chatSection").style.display = view === "chat" ? "block" : "none";

    if (view === "home") renderHomeView();
    if (view === "profile") renderOwnProfile();
    if (view === "search") renderSearchView();
    if (view === "chat") renderChatView();
}

function renderLayout() {
    const loggedIn = localStorage.getItem("loggedIn") === "true";
    document.getElementById("authView").style.display = loggedIn ? "none" : "block";
    document.getElementById("dashboardView").style.display = loggedIn ? "flex" : "none";

    const welcome = document.getElementById("welcome");
    const navAvatar = document.getElementById("navAvatar");
    const logoutBtn = document.getElementById("logoutBtn");

    if (loggedIn) {
        const name = getActiveUserName();
        const profilePic = getActiveProfilePic();
        welcome.textContent = name || "Guest";
        navAvatar.innerHTML = getAvatarHtml({ name, profile_pic: profilePic }, "small");
        logoutBtn.style.display = "inline-block";
        setActiveView(activeView || "home");
    } else {
        welcome.textContent = "Guest";
        navAvatar.innerHTML = "";
        logoutBtn.style.display = "none";
    }
}

function renderHomeView() {
    const homeSection = document.getElementById("homeSection");
    homeSection.innerHTML = `
        <div class="card">
            <h2>Home Feed</h2>
            <textarea id="postText" placeholder="What's on your mind?"></textarea>
            <button class="primary-btn" onclick="createPost()">Post</button>
        </div>
        <div id="feedList"></div>
    `;
    renderPosts();
}

function formatPostTime(value) {
    if (!value) return "Just now";

    const diff = Date.now() - new Date(value).getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (minutes < 1) return "Just now";
    if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
    if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
    if (days === 1) return "Yesterday";
    if (days < 7) return `${days} days ago`;
    return new Date(value).toLocaleDateString();
}

function renderPosts() {
    const feedList = document.getElementById("feedList");
    if (!feedList) return;

    const email = getActiveUserEmail();
    fetch(`/posts${email ? `?email=${encodeURIComponent(email)}` : ""}`)
        .then((res) => res.json())
        .then((posts) => {
            allPosts = posts || [];
            if (allPosts.length === 0) {
                feedList.innerHTML = '<div class="empty-state">No posts yet.</div>';
                return;
            }

            feedList.innerHTML = "";
            allPosts.forEach((post) => {
                const deleteButton = post.user_name === getActiveUserName()
                    ? `<button class="secondary-btn" onclick="deletePost(${post.id})">Delete</button>`
                    : "";
                const timeText = formatPostTime(post.created_at);
                const avatar = getAvatarHtml({ name: post.user_name, profile_pic: post.profile_pic }, "small");
                const likeLabel = post.likedByCurrentUser ? "Liked" : `❤️ Like (${post.likes || 0})`;
                const likeButtonClass = post.likedByCurrentUser ? "primary-btn" : "secondary-btn";

                feedList.innerHTML += `
                    <div class="post-card">
                        <div class="post-header">
                            <div class="post-user">
                                ${avatar}
                                <div>
                                    <strong>${post.user_name}</strong>
                                    <div class="post-meta">${timeText}</div>
                                </div>
                            </div>
                            ${deleteButton}
                        </div>
                        <div class="post-content">${post.content}</div>
                        <div class="post-actions">
                            <button class="${likeButtonClass}" onclick="likePost(${post.id}, this)" ${post.likedByCurrentUser ? "disabled" : ""}>${likeLabel}</button>
                        </div>
                        <div class="comments" id="comments-${post.id}"></div>
                        <div class="comment-box-row">
                            <input type="text" id="comment-${post.id}" placeholder="Write a comment">
                            <button class="secondary-btn" onclick="addComment(${post.id})">Comment</button>
                        </div>
                    </div>
                `;

                fetch(`/comments/${post.id}`)
                    .then((res) => res.json())
                    .then((comments) => {
                        const container = document.getElementById(`comments-${post.id}`);
                        if (!container) return;
                        container.innerHTML = comments.map((comment) => {
                            const commenter = { name: comment.user_name || getActiveUserName(), profile_pic: comment.profile_pic || getActiveProfilePic() };
                            return `
                                <div class="comment-item">
                                    ${getAvatarHtml(commenter, "small")}
                                    <div class="comment-box">${comment.comment}</div>
                                </div>
                            `;
                        }).join("");
                    });
            });
        })
        .catch((err) => console.log(err));
}

function createPost() {
    if (localStorage.getItem("loggedIn") !== "true") {
        alert("Please Login First");
        return;
    }

    const content = document.getElementById("postText").value.trim();
    if (!content) {
        alert("Please write something!");
        return;
    }

    fetch("/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, user_name: getActiveUserName() })
    })
    .then((res) => res.json())
    .then(() => {
        document.getElementById("postText").value = "";
        renderPosts();
    })
    .catch((err) => console.log(err));
}

function deletePost(postId) {
    fetch(`/posts/${postId}`, { method: "DELETE" })
        .then((res) => res.json())
        .then(() => renderPosts())
        .catch((err) => console.log(err));
}

function likePost(postId, button) {
    const email = getActiveUserEmail();
    if (!email) {
        alert("Please Login First");
        return;
    }

    fetch(`/posts/${postId}/like`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email })
    })
        .then((res) => res.json())
        .then((data) => {
            if (!data.success) {
                if (button) {
                    button.textContent = "Already Liked";
                    button.disabled = true;
                    button.className = "primary-btn";
                }
                alert(data.message || "You have already liked this post.");
                return;
            }

            if (button) {
                button.textContent = "Liked";
                button.disabled = true;
                button.className = "primary-btn";
            }
            renderPosts();
        })
        .catch((err) => console.log(err));
}

function addComment(postId) {
    const input = document.getElementById(`comment-${postId}`);
    const comment = input.value.trim();
    if (!comment) {
        alert("Write a comment");
        return;
    }

    fetch("/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ post_id: postId, comment, user_name: getActiveUserName() })
    })
    .then((res) => res.json())
    .then(() => {
        input.value = "";
        renderPosts();
    })
    .catch((err) => console.log(err));
}

function renderOwnProfile() {
    const section = document.getElementById("profileSection");
    const name = getActiveUserName();
    const email = getActiveUserEmail();
    const profilePic = getActiveProfilePic();
    const myPosts = allPosts.filter((post) => post.user_name === name);

    section.innerHTML = `
        <div class="card profile-card">
            <div class="profile-header">
                ${getAvatarHtml({ name, profile_pic: profilePic }, "large")}
                <div class="profile-meta">
                    <h3>${name}</h3>
                    <p>${email}</p>
                    <button class="secondary-btn" onclick="toggleProfileEditor()">Edit Profile</button>
                </div>
            </div>
            <div id="profileEditor" class="profile-form" style="display:none;">
                <input id="editName" value="${name}">
                <input id="editEmail" value="${email}">
                <input type="file" id="editFile">
                <button class="primary-btn" onclick="saveProfileChanges()">Save Changes</button>
            </div>
            <h3>My Posts</h3>
            ${myPosts.length === 0 ? '<div class="empty-state">You have no posts yet.</div>' : myPosts.map((post) => `<div class="profile-post">${post.content}</div>`).join("")}
        </div>
    `;
}

function toggleProfileEditor() {
    const editor = document.getElementById("profileEditor");
    if (editor) editor.style.display = editor.style.display === "none" ? "flex" : "none";
}

function saveProfileChanges() {
    const currentEmail = getActiveUserEmail();
    const formData = new FormData();
    formData.append("currentEmail", currentEmail);
    formData.append("name", document.getElementById("editName").value.trim());
    formData.append("newEmail", document.getElementById("editEmail").value.trim());
    formData.append("oldName", getActiveUserName());

    const file = document.getElementById("editFile").files[0];
    if (file) {
        formData.append("profile", file);
    }

    fetch("/edit-profile", { method: "POST", body: formData })
        .then((res) => res.json())
        .then((data) => {
            if (data.success) {
                localStorage.setItem("name", document.getElementById("editName").value.trim());
                localStorage.setItem("email", document.getElementById("editEmail").value.trim());
                if (data.profilePic) {
                    localStorage.setItem("profilePic", data.profilePic);
                }
                renderLayout();
                renderOwnProfile();
                alert("Profile Updated");
            } else {
                alert(data.message || "Update failed");
            }
        })
        .catch((err) => console.log(err));
}

function renderSearchView() {
    const section = document.getElementById("searchSection");
    section.innerHTML = `
        <div class="card search-card">
            <h2>Search Users</h2>
            <input id="searchInput" placeholder="Search by name">
            <div id="searchResults" class="search-results"></div>
        </div>
    `;

    document.getElementById("searchInput").addEventListener("input", () => {
        searchUsers();
    });
}

function searchUsers() {
    const query = document.getElementById("searchInput").value.trim();
    const resultsBox = document.getElementById("searchResults");
    if (!query) {
        resultsBox.innerHTML = "<div class='empty-state'>Type a name to search.</div>";
        return;
    }

    fetch(`/users/search?name=${encodeURIComponent(query)}`)
        .then((res) => res.json())
        .then((users) => {
            if (!users.length) {
                resultsBox.innerHTML = "<div class='empty-state'>No users found.</div>";
                return;
            }

            resultsBox.innerHTML = users.map((user) => `
                <button class="search-item" onclick="showUserProfile('${user.name}')">
                    ${getAvatarHtml(user, "small")}
                    <span><strong>${user.name}</strong><br>${user.email}</span>
                </button>
            `).join("");
        })
        .catch((err) => console.log(err));
}

function showUserProfile(name) {
    fetch(`/users/${encodeURIComponent(name)}/profile`)
        .then((res) => res.json())
        .then((data) => {
            if (!data.success) {
                alert(data.message || "User not found");
                return;
            }

            const section = document.getElementById("profileSection");
            const currentEmail = getActiveUserEmail();
            const otherEmail = data.user.email;
            const isOwnProfile = currentEmail && currentEmail === otherEmail;

            let friendButton = "";
            if (!isOwnProfile) {
                friendButton = `<button class="secondary-btn" onclick="addFriend('${otherEmail}')">Add Friend</button>`;
            }

            section.innerHTML = `
                <div class="card profile-card">
                    <div class="profile-header">
                        ${getAvatarHtml(data.user, "large")}
                        <div class="profile-meta">
                            <h3>${data.user.name}</h3>
                            <p>${data.user.email}</p>
                            ${friendButton}
                            <button class="primary-btn" onclick="startChat('${data.user.name}')">Message</button>
                        </div>
                    </div>
                    <h3>Posts</h3>
                    ${data.posts.length === 0 ? '<div class="empty-state">No posts yet.</div>' : data.posts.map((post) => `<div class="profile-post">${post.content}</div>`).join("")}
                </div>
            `;
            setActiveView("profile");
        })
        .catch((err) => console.log(err));
}

function addFriend(otherEmail) {
    fetch("/friends/add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ senderEmail: getActiveUserEmail(), receiverEmail: otherEmail })
    })
    .then((res) => res.json())
    .then((data) => {
        alert(data.status === "friends" ? "Already Friends" : "Friend Added");
    })
    .catch((err) => console.log(err));
}

function renderChatView() {
    const section = document.getElementById("chatSection");
    section.innerHTML = `
        <div class="chat-shell">
            <div class="card chat-list" id="chatList"></div>
            <div class="card chat-window">
                <div id="chatHeader"></div>
                <div id="chatMessages" class="chat-messages"></div>
                <div class="comment-box-row">
                    <input id="chatInput" placeholder="Type a message">
                    <button class="primary-btn" onclick="sendMessage()">Send</button>
                </div>
            </div>
        </div>
    `;
    loadConversations();
}

function loadConversations() {
    fetch(`/conversations?email=${encodeURIComponent(getActiveUserEmail())}`)
        .then((res) => res.json())
        .then((messages) => {
            const list = document.getElementById("chatList");
            if (!list) return;

            const partners = [];
            messages.forEach((msg) => {
                const otherEmail = msg.sender_email === getActiveUserEmail() ? msg.receiver_email : msg.sender_email;
                if (!partners.find((item) => item.otherEmail === otherEmail)) {
                    partners.push({ otherEmail, lastMessage: msg.message, createdAt: msg.created_at });
                }
            });

            if (!partners.length) {
                list.innerHTML = '<div class="empty-state">No conversations yet.</div>';
                return;
            }

            list.innerHTML = partners.map((partner) => `
                <button class="chat-person" onclick="openConversation('${partner.otherEmail}')">
                    <strong>${partner.otherEmail}</strong>
                    <div class="post-meta">${partner.lastMessage}</div>
                </button>
            `).join("");

            if (currentChatPartner) {
                openConversation(currentChatPartner);
            }
        })
        .catch((err) => console.log(err));
}

function openConversation(otherEmail) {
    currentChatPartner = otherEmail;
    document.getElementById("chatHeader").innerHTML = `<h3>${otherEmail}</h3>`;
    fetch(`/messages?email=${encodeURIComponent(getActiveUserEmail())}&otherEmail=${encodeURIComponent(otherEmail)}`)
        .then((res) => res.json())
        .then((messages) => {
            const chatMessages = document.getElementById("chatMessages");
            chatMessages.innerHTML = messages.map((msg) => {
                const isMe = msg.sender_email === getActiveUserEmail();
                return `<div class="message-bubble ${isMe ? "me" : ""}">${msg.message}</div>`;
            }).join("");
        })
        .catch((err) => console.log(err));
}

function startChat(name) {
    currentChatPartner = name;
    setActiveView("chat");
    openConversation(name);
}

function sendMessage() {
    const input = document.getElementById("chatInput");
    const message = input.value.trim();
    if (!message || !currentChatPartner) return;

    fetch("/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ senderEmail: getActiveUserEmail(), receiverEmail: currentChatPartner, message })
    })
    .then((res) => res.json())
    .then(() => {
        input.value = "";
        openConversation(currentChatPartner);
        loadConversations();
    })
    .catch((err) => console.log(err));
}

function register() {
    const name = document.getElementById("name").value.trim();
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    fetch("/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password })
    })
    .then((res) => res.json())
    .then((data) => {
        alert(data.message);
    })
    .catch((err) => console.log(err));
}

function login() {
    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;

    fetch("/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
    })
    .then((res) => res.json())
    .then((data) => {
        if (data.success) {
            localStorage.setItem("loggedIn", "true");
            localStorage.setItem("name", data.name);
            localStorage.setItem("email", data.email || email);
            localStorage.setItem("profilePic", data.profilePic || "");
            renderLayout();
            renderPosts();
        }
        alert(data.message);
    })
    .catch((err) => console.log(err));
}

function logout() {
    localStorage.removeItem("loggedIn");
    localStorage.removeItem("name");
    localStorage.removeItem("email");
    localStorage.removeItem("profilePic");
    activeView = "home";
    currentChatPartner = null;
    renderLayout();
}

window.addEventListener("load", () => {
    renderLayout();
});

function loadUserInfoFromServer() {
    const email = getActiveUserEmail();
    if (!email) return;

    fetch(`/user-info?email=${encodeURIComponent(email)}`)
        .then((res) => res.json())
        .then((data) => {
            if (data.success) {
                localStorage.setItem("name", data.name);
                localStorage.setItem("email", data.email || email);
                if (data.profilePic) localStorage.setItem("profilePic", data.profilePic);
                renderLayout();
            }
        })
        .catch((err) => console.log(err));
}

window.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".nav-link").forEach((btn) => {
        btn.addEventListener("click", () => {
            if (localStorage.getItem("loggedIn") !== "true") return;
            setActiveView(btn.dataset.view);
        });
    });
    loadUserInfoFromServer();
    renderPosts();
});
