const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const path = require("path");
const cors = require("cors");

// Import collectors
const systemCollector = require("./collectors/system");
const processCollector = require("./collectors/processes");
const applicationCollector = require("./collectors/applications");

class ServerMonitor {
  constructor() {
    this.app = express();
    this.server = http.createServer(this.app);
    this.wss = new WebSocket.Server({ server: this.server });
    this.clients = new Set();
    this.isCollecting = false;
    this.collectionInterval = null;

    this.setupMiddleware();
    this.setupRoutes();
    this.setupWebSocket();
    this.startDataCollection();
  }

  setupMiddleware() {
    this.app.use(cors());
    this.app.use(express.json());
    this.app.use(express.static(path.join(__dirname, "public")));
  }

  setupRoutes() {
    // Serve dashboard
    this.app.get("/", (req, res) => {
      res.sendFile(path.join(__dirname, "public", "index.html"));
    });

    // API endpoints
    this.app.get("/api/system", async (req, res) => {
      try {
        const data = await this.collectAllData();
        res.json(data);
      } catch (error) {
        console.error("API Error:", error);
        res.status(500).json({ error: "Failed to collect system data" });
      }
    });

    // Health check
    this.app.get("/health", (req, res) => {
      res.json({
        status: "ok",
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        clients: this.clients.size,
      });
    });
  }

  setupWebSocket() {
    this.wss.on("connection", (ws) => {
      console.log("Client connected");
      this.clients.add(ws);

      // Send initial data
      this.collectAllData()
        .then((data) => {
          ws.send(JSON.stringify({ type: "data", payload: data }));
        })
        .catch(console.error);

      ws.on("close", () => {
        console.log("Client disconnected");
        this.clients.delete(ws);
      });

      ws.on("error", (error) => {
        console.error("WebSocket error:", error);
        this.clients.delete(ws);
      });
    });
  }

  async collectAllData() {
    try {
      const [systemData, processData, applicationData] = await Promise.all([
        systemCollector.collect(),
        processCollector.collect(),
        applicationCollector.collect(),
      ]);

      return {
        timestamp: Date.now(),
        system: systemData,
        processes: processData,
        applications: applicationData,
      };
    } catch (error) {
      console.error("Data collection error:", error);
      return {
        timestamp: Date.now(),
        system: null,
        processes: [],
        applications: [],
        error: error.message,
      };
    }
  }

  broadcastData(data) {
    const message = JSON.stringify({ type: "data", payload: data });
    this.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.send(message);
        } catch (error) {
          console.error("Error sending to client:", error);
          this.clients.delete(client);
        }
      }
    });
  }

  startDataCollection() {
    if (this.isCollecting) return;

    this.isCollecting = true;
    console.log("Starting data collection...");

    // Collect data every 5 seconds
    this.collectionInterval = setInterval(async () => {
      try {
        const data = await this.collectAllData();
        this.broadcastData(data);
      } catch (error) {
        console.error("Collection cycle error:", error);
      }
    }, 5000);
  }

  stopDataCollection() {
    if (!this.isCollecting) return;

    this.isCollecting = false;
    if (this.collectionInterval) {
      clearInterval(this.collectionInterval);
      this.collectionInterval = null;
    }
    console.log("Data collection stopped");
  }

  start(port = 3000) {
    this.server.listen(port, () => {
      console.log(`🚀 Server Monitor running on http://localhost:${port}`);
      console.log(`📊 Dashboard: http://localhost:${port}`);
      console.log(`🔌 WebSocket: ws://localhost:${port}`);
      console.log(
        `💾 Memory usage: ${Math.round(
          process.memoryUsage().heapUsed / 1024 / 1024
        )}MB`
      );
    });

    // Graceful shutdown
    process.on("SIGINT", () => {
      console.log("\n🛑 Shutting down gracefully...");
      this.stopDataCollection();
      this.server.close(() => {
        console.log("✅ Server stopped");
        process.exit(0);
      });
    });
  }
}

// Start the server
const monitor = new ServerMonitor();
const PORT = process.env.PORT || 3000;
monitor.start(PORT);

module.exports = ServerMonitor;
