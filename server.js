const express = require("express");
const mysql = require("mysql2");
const cors = require("cors");
const multer = require("multer");
const bcrypt = require("bcrypt");

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static("public"));

const db = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: Number(process.env.DB_PORT),
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    connectTimeout: 10000
});

function ensureSchema() {
    const queries = [
        `CREATE TABLE IF NOT EXISTS users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            email VARCHAR(255) NOT NULL UNIQUE,
            password VARCHAR(255) NOT NULL,
            profile_pic VARCHAR(255) DEFAULT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )`,
        `CREATE TABLE IF NOT EXISTS posts (
            id INT AUTO_INCREMENT PRIMARY KEY,
            content TEXT NOT NULL,
            likes INT DEFAULT 0,
            user_name VARCHAR(255) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )`,
        `CREATE TABLE IF NOT EXISTS comments (
            id INT AUTO_INCREMENT PRIMARY KEY,
            post_id INT NOT NULL,
            comment TEXT NOT NULL,
            user_name VARCHAR(255) DEFAULT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )`,
        `CREATE TABLE IF NOT EXISTS post_likes (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            post_id INT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY unique_like (user_id, post_id)
        )`,
        `CREATE TABLE IF NOT EXISTS friends (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_email VARCHAR(255) NOT NULL,
            friend_email VARCHAR(255) NOT NULL,
            status VARCHAR(20) DEFAULT 'accepted',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY unique_friendship (user_email, friend_email)
        )`,
        `CREATE TABLE IF NOT EXISTS messages (
            id INT AUTO_INCREMENT PRIMARY KEY,
            sender_email VARCHAR(255) NOT NULL,
            receiver_email VARCHAR(255) NOT NULL,
            message TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )`
    ];

    queries.forEach((query) => {
        db.query(query, (err) => {
            if (err) {
                console.log(err);
            }
        });
    });

    db.query("DELETE t1 FROM post_likes t1 INNER JOIN post_likes t2 WHERE t1.id > t2.id AND t1.user_id = t2.user_id AND t1.post_id = t2.post_id", (err) => {
        if (err && err.code !== "ER_NO_SUCH_TABLE") {
            console.log(err);
        }

        db.query("ALTER TABLE post_likes ADD UNIQUE INDEX unique_like (user_id, post_id)", (indexErr) => {
            if (indexErr && !["ER_DUP_KEYNAME", "ER_DUP_ENTRY", "1061"].includes(indexErr.code)) {
                console.log(indexErr);
            }
        });
    });
}

db.getConnection((err, connection) => {
    if (err) {
        console.error("MySQL connection failed:", err.message);
        return;
    }

    connection.release();
    console.log("✅ MySQL Connected");
    ensureSchema();
});

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, "public/uploads");
    },
    filename: function (req, file, cb) {
        cb(null, Date.now() + "-" + file.originalname);
    }
});

const upload = multer({ storage: storage });

function getUserIdByEmail(email, callback) {
    if (!email) {
        return callback(null, null);
    }

    db.query("SELECT id FROM users WHERE email = ?", [email], (err, result) => {
        if (err) {
            return callback(err, null);
        }

        callback(null, result[0] ? result[0].id : null);
    });
}

app.post("/upload", upload.single("profile"), (req, res) => {

    if (!req.file) {
        return res.json({
            success: false,
            message: "No File Selected"
        });
    }

    res.json({
        success: true,
        image: "/uploads/" + req.file.filename
    });

});

const PORT = process.env.PORT || 3000;

// Home Route
app.get("/", (req, res) => {
    res.send("Server is Running 🚀");
});

app.use((req, res, next) => {
    console.log(req.method, req.url);
    next();
});

// Register User
app.post("/register", (req, res) => {

    const { name, email, password } = req.body;

    bcrypt.hash(password, 10, (err, hashedPassword) => {
        if (err) {
            console.log(err);
            return res.status(500).json({
                message: "Registration Failed"
            });
        }

        const sql = "INSERT INTO users (name, email, password) VALUES (?, ?, ?)";

        db.query(sql, [name, email, hashedPassword], (insertErr) => {

            if (insertErr) {
                console.log(insertErr);
                return res.status(500).json({
                    message: "Registration Failed"
                });
            }

            res.json({
                message: "User Registered Successfully"
            });

        });
    });

});

// Login User
app.post("/login", (req, res) => {

    const { email, password } = req.body;

    const sql = "SELECT * FROM users WHERE email = ?";

    db.query(sql, [email], async (err, result) => {

        if (err) {
            return res.status(500).json({
                message: "Login Failed"
            });
        }

        if (result.length === 0) {
            return res.json({
                success: false,
                message: "Invalid Email or Password"
            });
        }

        const user = result[0];
        let passwordMatch = false;

        try {
            if (user.password.startsWith("$2")) {
                passwordMatch = await bcrypt.compare(password, user.password);
            } else {
                passwordMatch = password === user.password;
            }
        } catch (compareErr) {
            console.log(compareErr);
            return res.status(500).json({
                message: "Login Failed"
            });
        }

        if (passwordMatch) {
            if (user.password && !user.password.startsWith("$2")) {
                const newHash = await bcrypt.hash(password, 10);
                db.query("UPDATE users SET password = ? WHERE id = ?", [newHash, user.id], (updateErr) => {
                    if (updateErr) {
                        console.log(updateErr);
                    }
                });
            }

            res.json({
                success: true,
                message: "Login Successful",
                name: user.name,
                email: user.email,
                id: user.id,
                profilePic: user.profile_pic
            });
        } else {
            res.json({
                success: false,
                message: "Invalid Email or Password"
            });
        }

    });

});

app.get("/user-info", (req, res) => {

    const email = req.query.email;

    if (!email) {
        return res.status(400).json({
            success: false,
            message: "Email is required"
        });
    }

    const sql = "SELECT name, email, profile_pic FROM users WHERE email = ?";

    db.query(sql, [email], (err, result) => {

        if (err) {
            console.log(err);
            return res.status(500).json({
                success: false,
                message: "User Info Load Failed"
            });
        }

        if (result.length === 0) {
            return res.status(404).json({
                success: false,
                message: "User Not Found"
            });
        }

        res.json({
            success: true,
            name: result[0].name,
            email: result[0].email,
            profilePic: result[0].profile_pic
        });

    });

});

app.post("/edit-profile", upload.single("profile"), (req, res) => {
    const currentEmail = req.body.currentEmail;
    const newName = req.body.name;
    const newEmail = req.body.newEmail;

    if (!currentEmail || !newName || !newEmail) {
        return res.status(400).json({ success: false, message: "Missing profile details" });
    }

    let sql = "UPDATE users SET name = ?, email = ? WHERE email = ?";
    let params = [newName, newEmail, currentEmail];

    if (req.file) {
        const profilePic = "/uploads/" + req.file.filename;
        sql = "UPDATE users SET name = ?, email = ?, profile_pic = ? WHERE email = ?";
        params = [newName, newEmail, profilePic, currentEmail];
    }

    db.query(sql, params, (err) => {
        if (err) {
            console.log(err);
            return res.status(500).json({ success: false, message: "Profile Update Failed" });
        }

        res.json({ success: true, message: "Profile Updated" });
    });
});

app.get("/users/search", (req, res) => {

    const name = req.query.name || "";

    const sql = "SELECT id, name, email, profile_pic FROM users WHERE LOWER(name) LIKE LOWER(?) ORDER BY name LIMIT 10";

    db.query(sql, [`%${name}%`], (err, result) => {

        if (err) {
            console.log(err);
            return res.status(500).json({
                message: "Search Failed"
            });
        }

        res.json(result);

    });

});

app.get("/users/:name/profile", (req, res) => {

    const name = req.params.name;

    const userSql = "SELECT id, name, email, profile_pic FROM users WHERE name = ?";

    db.query(userSql, [name], (err, userResult) => {

        if (err) {
            console.log(err);
            return res.status(500).json({
                message: "Profile Load Failed"
            });
        }

        if (userResult.length === 0) {
            return res.status(404).json({
                success: false,
                message: "User Not Found"
            });
        }

        const user = userResult[0];

        const postsSql = "SELECT id, content, likes, user_name FROM posts WHERE user_name = ? ORDER BY id DESC";

        db.query(postsSql, [name], (postErr, postsResult) => {

            if (postErr) {
                console.log(postErr);
                return res.status(500).json({
                    message: "Posts Load Failed"
                });
            }

            res.json({
                success: true,
                user: user,
                posts: postsResult
            });

        });

    });

});

app.post("/upload-profile", upload.single("profile"), (req, res) => {

    const email = req.body.email;
    const profilePic = "/uploads/" + req.file.filename;

    const sql = "UPDATE users SET profile_pic = ? WHERE email = ?";

    db.query(sql, [profilePic, email], (err) => {

        if (err) {
            console.log(err);
            return res.status(500).json({
                message: "Upload Failed"
            });
        }

        const imagePath = "/uploads/" + req.file.filename;
const name = req.body.name;

db.query(
    "UPDATE users SET profile_pic = ? WHERE name = ?",
    [imagePath, name],
    (err) => {
        if (err) {
            console.log(err);
        }
    }
);

       res.json({
    success: true,
    image: imagePath
});

    });

});
// Create Post
app.post("/posts", (req, res) => {

    const { content, user_name } = req.body;

const sql = "INSERT INTO posts (content, user_name) VALUES (?, ?)";

db.query(sql, [content, user_name], 
    (err,result) => {

        if (err) {
            console.log(err);
            return res.status(500).json({
                message: "Post Save Failed"
            });
        }

        res.json({
            message: "Post Saved Successfully"
        });

    });

});

app.get("/posts", (req, res) => {
    const email = req.query.email;
    const sql = "SELECT posts.id, posts.content, posts.likes, posts.user_name, posts.created_at, users.profile_pic FROM posts LEFT JOIN users ON posts.user_name = users.name ORDER BY posts.id DESC";

    db.query(sql, (err, result) => {
        if (err) {
            console.log(err);
            return res.status(500).json({ message: "Error" });
        }

        if (!email) {
            return res.json(result.map((post) => ({ ...post, likedByCurrentUser: false })));
        }

        getUserIdByEmail(email, (userErr, userId) => {
            if (userErr) {
                console.log(userErr);
                return res.status(500).json({ message: "Error" });
            }

            if (!userId) {
                return res.json(result.map((post) => ({ ...post, likedByCurrentUser: false })));
            }

            db.query("SELECT post_id FROM post_likes WHERE user_id = ?", [userId], (likeErr, likedRows) => {
                if (likeErr) {
                    console.log(likeErr);
                    return res.status(500).json({ message: "Error" });
                }

                const likedPostIds = new Set((likedRows || []).map((row) => row.post_id));
                res.json(result.map((post) => ({ ...post, likedByCurrentUser: likedPostIds.has(post.id) })));
            });
        });
    });
});

app.use((req, res, next) => {
    console.log(req.method, req.url);
    next();
});

// Delete Post
app.delete("/posts/:id", (req, res) => {

    console.log("DELETE route hit:", req.params.id);
    const id = req.params.id;

    const sql = "DELETE FROM posts WHERE id = ?";

    db.query(sql, [id], (err, result) => {

        if (err) {
            console.log(err);
            return res.status(500).json({
                message: "Delete Failed"
            });
        }

        res.json({
            message: "Post Deleted Successfully"
        });

    });

});

// Like Post
app.put("/posts/:id/like", (req, res) => {
    const id = req.params.id;
    const email = req.body.email;

    if (!email) {
        return res.status(400).json({ success: false, message: "Email required" });
    }

    getUserIdByEmail(email, (userErr, userId) => {
        if (userErr) {
            console.log(userErr);
            return res.status(500).json({ success: false, message: "Like Failed" });
        }

        if (!userId) {
            return res.status(404).json({ success: false, message: "User Not Found" });
        }

        db.query("SELECT id FROM post_likes WHERE user_id = ? AND post_id = ?", [userId, id], (checkErr, existing) => {
            if (checkErr) {
                console.log(checkErr);
                return res.status(500).json({ success: false, message: "Like Failed" });
            }

            if (existing.length > 0) {
                return res.json({ success: false, message: "You have already liked this post." });
            }

            db.query("INSERT INTO post_likes (user_id, post_id) VALUES (?, ?)", [userId, id], (insertErr) => {
                if (insertErr) {
                    if (insertErr.code === "ER_DUP_ENTRY") {
                        return res.json({ success: false, message: "You have already liked this post." });
                    }
                    console.log(insertErr);
                    return res.status(500).json({ success: false, message: "Like Failed" });
                }

                db.query("UPDATE posts SET likes = likes + 1 WHERE id = ?", [id], (updateErr) => {
                    if (updateErr) {
                        console.log(updateErr);
                        return res.status(500).json({ success: false, message: "Like Failed" });
                    }

                    res.json({ success: true, message: "Post liked successfully." });
                });
            });
        });
    });
});

// Add Comment
app.post("/comments", (req, res) => {

    const { post_id, comment } = req.body;

    const sql = "INSERT INTO comments (post_id, comment) VALUES (?, ?)";

    db.query(sql, [post_id, comment], (err, result) => {

        if (err) {
            console.log(err);
            return res.status(500).json({
                message: "Comment Failed"
            });
        }

        res.json({
            message: "Comment Added Successfully"
        });

    });

});

app.get("/comments/:postId", (req, res) => {

    const postId = req.params.postId;

    const sql = "SELECT * FROM comments WHERE post_id = ? ORDER BY id ASC";

    db.query(sql, [postId], (err, result) => {

        if (err) {
            console.log(err);
            return res.status(500).json({
                message: "Error"
            });
        }

        res.json(result);

    });

});

app.get("/friends", (req, res) => {
    const email = req.query.email;
    if (!email) {
        return res.status(400).json({ success: false, message: "Email required" });
    }

    const sql = `SELECT users.name, users.email, users.profile_pic FROM friends
                LEFT JOIN users ON users.email = friends.friend_email
                WHERE friends.user_email = ? AND friends.status = 'accepted'`;

    db.query(sql, [email], (err, result) => {
        if (err) {
            console.log(err);
            return res.status(500).json({ success: false, message: "Could not load friends" });
        }
        res.json(result);
    });
});

app.post("/friends/add", (req, res) => {
    const { senderEmail, receiverEmail } = req.body;
    if (!senderEmail || !receiverEmail || senderEmail === receiverEmail) {
        return res.status(400).json({ success: false, message: "Invalid request" });
    }

    const checkSql = `SELECT * FROM friends WHERE (user_email = ? AND friend_email = ?) OR (user_email = ? AND friend_email = ?)`;
    db.query(checkSql, [senderEmail, receiverEmail, receiverEmail, senderEmail], (checkErr, existing) => {
        if (checkErr) {
            console.log(checkErr);
            return res.status(500).json({ success: false, message: "Unable to add friend" });
        }

        if (existing.length > 0) {
            return res.json({ success: true, status: "friends" });
        }

        const insertSql = `INSERT INTO friends (user_email, friend_email, status) VALUES (?, ?, 'accepted')`;
        db.query(insertSql, [senderEmail, receiverEmail], (insertErr) => {
            if (insertErr) {
                console.log(insertErr);
                return res.status(500).json({ success: false, message: "Unable to add friend" });
            }
            return res.json({ success: true, status: "added" });
        });
    });
});

app.get("/conversations", (req, res) => {
    const email = req.query.email;
    if (!email) {
        return res.status(400).json({ success: false, message: "Email required" });
    }

    const sql = `SELECT sender_email, receiver_email, message, created_at FROM messages
                WHERE sender_email = ? OR receiver_email = ?
                ORDER BY created_at DESC`;

    db.query(sql, [email, email], (err, result) => {
        if (err) {
            console.log(err);
            return res.status(500).json({ success: false, message: "Could not load chats" });
        }
        res.json(result);
    });
});

app.get("/messages", (req, res) => {
    const email = req.query.email;
    const otherEmail = req.query.otherEmail;
    if (!email || !otherEmail) {
        return res.status(400).json({ success: false, message: "Missing chat details" });
    }

    const sql = `SELECT sender_email, receiver_email, message, created_at FROM messages
                WHERE (sender_email = ? AND receiver_email = ?) OR (sender_email = ? AND receiver_email = ?)
                ORDER BY created_at ASC`;

    db.query(sql, [email, otherEmail, otherEmail, email], (err, result) => {
        if (err) {
            console.log(err);
            return res.status(500).json({ success: false, message: "Could not load messages" });
        }
        res.json(result);
    });
});

app.post("/messages", (req, res) => {
    const { senderEmail, receiverEmail, message } = req.body;
    if (!senderEmail || !receiverEmail || !message) {
        return res.status(400).json({ success: false, message: "Message incomplete" });
    }

    const sql = "INSERT INTO messages (sender_email, receiver_email, message) VALUES (?, ?, ?)";
    db.query(sql, [senderEmail, receiverEmail, message], (err) => {
        if (err) {
            console.log(err);
            return res.status(500).json({ success: false, message: "Could not send message" });
        }
        res.json({ success: true, message: "Message sent" });
    });
});

// Start Server
app.listen(PORT, () => {
    console.log(`🚀 Server is running on http://localhost:${PORT}`);
});