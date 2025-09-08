const si = require("systeminformation");
const { exec } = require("child_process");
const { promisify } = require("util");

const execAsync = promisify(exec);

class ProcessCollector {
  constructor() {
    this.processCache = new Map();
    this.lastCollection = 0;
  }

  async collect() {
    try {
      const processes = await si.processes();
      const networkConnections = await this.getNetworkConnections();

      // Filter and enhance processes
      const filteredProcesses = processes.list
        .filter((proc) => {
          // Include processes with CPU > 0% or Memory > 50MB
          return proc.cpu > 0 || proc.mem > 52428800; // 50MB in bytes
        })
        .map((proc) => this.enhanceProcess(proc, networkConnections))
        .sort((a, b) => b.cpu - a.cpu); // Sort by CPU usage

      // Group processes by type
      const groupedProcesses = this.groupProcessesByType(filteredProcesses);

      // Get top processes
      const topProcesses = filteredProcesses.slice(0, 20);

      return {
        timestamp: Date.now(),
        total: processes.all || 0,
        running: processes.running || 0,
        sleeping: processes.sleeping || 0,
        blocked: processes.blocked || 0,
        zombie: processes.zombie || 0,
        filtered: filteredProcesses.length,
        processes: filteredProcesses,
        grouped: groupedProcesses,
        top: topProcesses,
        connections: networkConnections,
      };
    } catch (error) {
      console.error("Process collection error:", error);
      return {
        timestamp: Date.now(),
        error: error.message,
        total: 0,
        processes: [],
        grouped: {},
        top: [],
        connections: [],
      };
    }
  }

  enhanceProcess(proc, connections) {
    const enhanced = {
      pid: proc.pid,
      ppid: proc.ppid,
      name: proc.name,
      command: proc.command,
      cpu: Number(proc.cpu) || 0,
      memory: proc.mem || 0,
      memoryPercent: Number(proc.memVsTotal) || 0,
      state: proc.state,
      started: proc.started,
      user: proc.user,
      priority: proc.priority,
      nice: proc.nice,
      threads: proc.threads || 1,
    };

    // Determine process type
    enhanced.type = this.detectProcessType(enhanced);

    // Format memory for display
    enhanced.memoryFormatted = this.formatBytes(enhanced.memory);

    // Add port information if available
    enhanced.ports = connections
      .filter((conn) => conn.pid === proc.pid)
      .map((conn) => conn.localPort)
      .filter((port, index, self) => self.indexOf(port) === index); // Unique ports

    // Add service detection
    enhanced.service = this.detectService(enhanced);

    return enhanced;
  }

  detectProcessType(proc) {
    const cmd = proc.command.toLowerCase();
    const name = proc.name.toLowerCase();

    // Node.js applications
    if (name.includes("node") || cmd.includes("node")) {
      return "nodejs";
    }

    // Python applications
    if (name.includes("python") || cmd.includes("python")) {
      return "python";
    }

    // Java applications
    if (name.includes("java") || cmd.includes("java")) {
      return "java";
    }

    // Web servers
    if (
      name.includes("nginx") ||
      name.includes("apache") ||
      name.includes("httpd")
    ) {
      return "webserver";
    }

    // Databases
    if (
      name.includes("mysql") ||
      name.includes("postgres") ||
      name.includes("mongo") ||
      name.includes("redis") ||
      name.includes("sqlite")
    ) {
      return "database";
    }

    // Docker
    if (name.includes("docker") || name.includes("containerd")) {
      return "docker";
    }

    // System services
    if (
      name.includes("systemd") ||
      name.includes("init") ||
      name.includes("kernel")
    ) {
      return "system";
    }

    // Development tools
    if (
      name.includes("code") ||
      name.includes("vim") ||
      name.includes("git") ||
      name.includes("npm") ||
      name.includes("yarn")
    ) {
      return "development";
    }

    return "other";
  }

  detectService(proc) {
    const cmd = proc.command.toLowerCase();
    const name = proc.name.toLowerCase();

    // Common services detection
    const services = {
      nginx: "NGINX Web Server",
      apache: "Apache Web Server",
      httpd: "Apache HTTP Server",
      mysql: "MySQL Database",
      mysqld: "MySQL Database",
      postgres: "PostgreSQL Database",
      mongod: "MongoDB Database",
      "redis-server": "Redis Cache",
      docker: "Docker Container",
      pm2: "PM2 Process Manager",
      ssh: "SSH Server",
      sshd: "SSH Daemon",
    };

    for (const [key, value] of Object.entries(services)) {
      if (name.includes(key) || cmd.includes(key)) {
        return value;
      }
    }

    // Check for package.json processes (Node.js apps)
    if (
      cmd.includes("package.json") ||
      cmd.includes("npm start") ||
      cmd.includes("yarn start")
    ) {
      return "Node.js Application";
    }

    return null;
  }

  groupProcessesByType(processes) {
    const grouped = {};

    processes.forEach((proc) => {
      if (!grouped[proc.type]) {
        grouped[proc.type] = {
          count: 0,
          totalCpu: 0,
          totalMemory: 0,
          processes: [],
        };
      }

      grouped[proc.type].count++;
      grouped[proc.type].totalCpu += proc.cpu;
      grouped[proc.type].totalMemory += proc.memory;
      grouped[proc.type].processes.push(proc);
    });

    // Sort processes within each group by CPU
    Object.values(grouped).forEach((group) => {
      group.processes.sort((a, b) => b.cpu - a.cpu);
      group.totalCpuFormatted = group.totalCpu.toFixed(1);
      group.totalMemoryFormatted = this.formatBytes(group.totalMemory);
    });

    return grouped;
  }

  async getNetworkConnections() {
    try {
      const connections = await si.networkConnections();
      return connections.map((conn) => ({
        protocol: conn.protocol,
        localAddress: conn.localAddress,
        localPort: conn.localPort,
        peerAddress: conn.peerAddress,
        peerPort: conn.peerPort,
        state: conn.state,
        pid: conn.pid,
      }));
    } catch (error) {
      console.error("Network connections error:", error);
      return [];
    }
  }

  formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
  }

  // Get processes by port
  async getProcessByPort(port) {
    try {
      const connections = await this.getNetworkConnections();
      return connections.find((conn) => conn.localPort === port);
    } catch (error) {
      console.error("Error getting process by port:", error);
      return null;
    }
  }

  // Kill process by PID (use with caution)
  async killProcess(pid, signal = "SIGTERM") {
    try {
      process.kill(pid, signal);
      return { success: true, message: `Process ${pid} killed with ${signal}` };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}

module.exports = new ProcessCollector();
