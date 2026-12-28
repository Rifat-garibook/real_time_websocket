const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 8080;

// In-memory news store with 2 starter articles
let newsList = [
  {
    id: crypto.randomUUID(),
    title: "Welcome to Real-Time News!",
    body: "Ei server ta WebSocket diye cholche. Notun news publish korlei sathe sathe Flutter app-e update hoye jabe.",
    category: "General",
    publishedAt: new Date().toISOString(),
  },
  {
    id: crypto.randomUUID(),
    title: "Flutter WebSocket Practice Ready",
    body: "web_socket_channel package diye connect koro ebong browser theke news publish kore test koro.",
    category: "Tech",
    publishedAt: new Date().toISOString(),
  },
];

// Helper: Get local Wi-Fi IP so real Android/iOS devices can connect
function getLocalIp() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === "IPv4" && !iface.internal) {
        return iface.address;
      }
    }
  }
  return "localhost";
}

// Helper: Parse JSON request body
function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk.toString();
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

// Create HTTP server (serves Admin UI + REST API)
const server = http.createServer(async (req, res) => {
  // Enable CORS for Flutter Web / external tools
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host}`);

  // Serve Admin Web UI at /
  if (req.method === "GET" && url.pathname === "/") {
    const htmlPath = path.join(__dirname, "public", "index.html");
    fs.readFile(htmlPath, (err, data) => {
      if (err) {
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end("Failed to load index.html");
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(data);
    });
    return;
  }

  // GET /api/news - fetch all news
  if (req.method === "GET" && url.pathname === "/api/news") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ news: newsList, connectedClients: wss.clients.size }));
    return;
  }

  // POST /api/news - publish a news item & broadcast via WebSocket
  if (req.method === "POST" && url.pathname === "/api/news") {
    try {
      const { title, body, category } = await parseBody(req);
      if (!title || !title.trim() || !body || !body.trim()) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Both 'title' and 'body' are required." }));
        return;
      }

      const newArticle = publishNews({
        title: title.trim(),
        body: body.trim(),
        category: (category && category.trim()) || "General",
      });

      res.writeHead(201, { "Content-Type": "application/json" });
      res.end(JSON.stringify(newArticle));
    } catch (err) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // DELETE /api/news/:id - delete a news item & broadcast via WebSocket
  if (req.method === "DELETE" && url.pathname.startsWith("/api/news/")) {
    const id = url.pathname.replace("/api/news/", "");
    const exists = newsList.some((item) => item.id === id);

    if (!exists) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "News item not found" }));
      return;
    }

    newsList = newsList.filter((item) => item.id !== id);
    broadcast({ type: "delete_news", data: { id } });
    console.log(`[NEWS DELETED] id=${id}`);

    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ deleted: true, id }));
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Route not found" }));
});

// Attach WebSocket Server to the same HTTP server
const wss = new WebSocketServer({ server });

function broadcast(payload) {
  const message = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === 1) {
      client.send(message);
    }
  });
}

function broadcastClientCount() {
  broadcast({ type: "client_count", data: { count: wss.clients.size } });
}

function publishNews({ title, body, category }) {
  const article = {
    id: crypto.randomUUID(),
    title,
    body,
    category: category || "General",
    publishedAt: new Date().toISOString(),
  };

  // Add newest article to the top of the list
  newsList.unshift(article);

  // Broadcast to all connected WebSocket clients
  broadcast({ type: "new_news", data: article });
  console.log(`[NEWS PUBLISHED] "${article.title}" -> sent to ${wss.clients.size} client(s)`);

  return article;
}

wss.on("connection", (ws, req) => {
  const clientIp = req.socket.remoteAddress;
  console.log(`[WS CONNECTED] ${clientIp} | Total clients: ${wss.clients.size}`);

  // Send existing news immediately upon connection
  ws.send(
    JSON.stringify({
      type: "initial_news",
      data: newsList,
    })
  );

  // Notify all clients of updated connection count
  broadcastClientCount();

  // Also allow clients (including Flutter) to send messages over WebSocket
  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString());

      // Support publishing news directly via WebSocket too
      if (msg.type === "publish_news" && msg.data?.title && msg.data?.body) {
        publishNews({
          title: String(msg.data.title).trim(),
          body: String(msg.data.body).trim(),
          category: msg.data.category ? String(msg.data.category).trim() : "General",
        });
      } else if (msg.type === "ping") {
        ws.send(JSON.stringify({ type: "pong", timestamp: new Date().toISOString() }));
      }
    } catch (err) {
      ws.send(JSON.stringify({ type: "error", message: "Invalid JSON payload" }));
    }
  });

  ws.on("close", () => {
    console.log(`[WS DISCONNECTED] ${clientIp} | Total clients: ${wss.clients.size}`);
    broadcastClientCount();
  });
});

server.listen(PORT, "0.0.0.0", () => {
  const localIp = getLocalIp();
  console.log("==================================================");
  console.log("  Real-Time News WebSocket Server is Running!");
  console.log("==================================================");
  console.log(`  Admin Publisher UI : http://localhost:${PORT}`);
  console.log(`  WebSocket (Local)  : ws://localhost:${PORT}`);
  console.log(`  Android Emulator   : ws://10.0.2.2:${PORT}`);
  console.log(`  Real Device (WiFi) : ws://${localIp}:${PORT}`);
  console.log("==================================================");
});
