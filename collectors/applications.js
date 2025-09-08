const fs = require("fs").promises;
const path = require("path");
const { exec } = require("child_process");
const { promisify } = require("util");

const execAsync = promisify(exec);

class ApplicationCollector {
  constructor() {
    this.applicationCache = new Map();
    this.lastScan = 0;
    this.scanInterval = 300000; // 5 minutes
  }

  async collect() {
    try {
      // Check if we need to rescan
      const now = Date.now();
      if (
        now - this.lastScan > this.scanInterval ||
        this.applicationCache.size === 0
      ) {
        await this.scanApplications();
        this.lastScan = now;
      }

      const applications = Array.from(this.applicationCache.values());

      return {
        timestamp: Date.now(),
        total: applications.length,
        applications: applications,
        grouped: this.groupApplicationsByType(applications),
      };
    } catch (error) {
      console.error("Application discovery error:", error);
      return {
        timestamp: Date.now(),
        error: error.message,
        total: 0,
        applications: [],
        grouped: {},
      };
    }
  }

  async scanApplications() {
    console.log("Scanning for applications...");
    this.applicationCache.clear();

    const scanPromises = [
      this.findNodeJSApps(),
      this.findPythonApps(),
      this.findDockerContainers(),
      this.findWebServers(),
      this.findDatabases(),
      this.findPM2Processes(),
      this.findSystemServices(),
    ];

    await Promise.allSettled(scanPromises);
    console.log(`Found ${this.applicationCache.size} applications`);
  }

  async findNodeJSApps() {
    try {
      // Find package.json files
      const { stdout } = await execAsync(
        'find /home /opt /var /usr/local -name "package.json" 2>/dev/null | head -50'
      ).catch(() => ({ stdout: "" }));
      const packageFiles = stdout
        .trim()
        .split("\n")
        .filter((line) => line);

      for (const packageFile of packageFiles) {
        try {
          const content = await fs.readFile(packageFile, "utf8");
          const packageData = JSON.parse(content);
          const appDir = path.dirname(packageFile);

          const app = {
            id: `nodejs-${path.basename(appDir)}`,
            name: packageData.name || path.basename(appDir),
            type: "nodejs",
            version: packageData.version || "unknown",
            path: appDir,
            configFile: packageFile,
            status: await this.checkNodeAppStatus(appDir, packageData),
            scripts: packageData.scripts || {},
            dependencies: Object.keys(packageData.dependencies || {}),
            devDependencies: Object.keys(packageData.devDependencies || {}),
            description: packageData.description || "",
            author: packageData.author || "",
            main: packageData.main || "index.js",
          };

          this.applicationCache.set(app.id, app);
        } catch (error) {
          // Skip invalid package.json files
        }
      }
    } catch (error) {
      console.error("Error finding Node.js apps:", error);
    }
  }

  async findPythonApps() {
    try {
      // Find requirements.txt files
      const { stdout } = await execAsync(
        'find /home /opt /var /usr/local -name "requirements.txt" 2>/dev/null | head -30'
      ).catch(() => ({ stdout: "" }));
      const requirementFiles = stdout
        .trim()
        .split("\n")
        .filter((line) => line);

      for (const reqFile of requirementFiles) {
        try {
          const appDir = path.dirname(reqFile);
          const requirements = await fs.readFile(reqFile, "utf8");
          const dependencies = requirements
            .split("\n")
            .filter((line) => line.trim() && !line.startsWith("#"))
            .map((line) =>
              line.split("==")[0].split(">=")[0].split("<=")[0].trim()
            );

          // Look for main Python files
          const pythonFiles = await this.findPythonFiles(appDir);

          const app = {
            id: `python-${path.basename(appDir)}`,
            name: path.basename(appDir),
            type: "python",
            path: appDir,
            configFile: reqFile,
            status: await this.checkPythonAppStatus(appDir),
            dependencies: dependencies,
            pythonFiles: pythonFiles,
            version: "unknown",
          };

          this.applicationCache.set(app.id, app);
        } catch (error) {
          // Skip invalid requirement files
        }
      }
    } catch (error) {
      console.error("Error finding Python apps:", error);
    }
  }

  async findDockerContainers() {
    try {
      const { stdout } = await execAsync(
        'docker ps --format "{{.ID}}|{{.Names}}|{{.Image}}|{{.Status}}|{{.Ports}}" 2>/dev/null'
      ).catch(() => ({ stdout: "" }));
      const containers = stdout
        .trim()
        .split("\n")
        .filter((line) => line);

      for (const container of containers) {
        const [id, name, image, status, ports] = container.split("|");

        const app = {
          id: `docker-${id}`,
          name: name,
          type: "docker",
          image: image,
          status: status.includes("Up") ? "running" : "stopped",
          ports: ports,
          containerId: id,
          version: image.split(":")[1] || "latest",
        };

        this.applicationCache.set(app.id, app);
      }
    } catch (error) {
      console.error("Error finding Docker containers:", error);
    }
  }

  async findWebServers() {
    try {
      // Check for nginx
      try {
        await execAsync("which nginx");
        const { stdout: nginxStatus } = await execAsync(
          "systemctl is-active nginx 2>/dev/null || service nginx status 2>/dev/null"
        ).catch(() => ({ stdout: "inactive" }));

        const app = {
          id: "nginx-webserver",
          name: "NGINX",
          type: "webserver",
          status: nginxStatus.includes("active") ? "running" : "stopped",
          configPath: "/etc/nginx/",
          service: "nginx",
          version: await this.getVersion("nginx -v"),
        };

        this.applicationCache.set(app.id, app);
      } catch (error) {
        // nginx not found
      }

      // Check for apache
      try {
        await execAsync("which apache2 || which httpd");
        const { stdout: apacheStatus } = await execAsync(
          "systemctl is-active apache2 2>/dev/null || systemctl is-active httpd 2>/dev/null"
        ).catch(() => ({ stdout: "inactive" }));

        const app = {
          id: "apache-webserver",
          name: "Apache",
          type: "webserver",
          status: apacheStatus.includes("active") ? "running" : "stopped",
          configPath: "/etc/apache2/ or /etc/httpd/",
          service: "apache2 or httpd",
          version: await this.getVersion("apache2 -v || httpd -v"),
        };

        this.applicationCache.set(app.id, app);
      } catch (error) {
        // apache not found
      }
    } catch (error) {
      console.error("Error finding web servers:", error);
    }
  }

  async findDatabases() {
    try {
      const databases = [
        { cmd: "mysql", service: "mysql", name: "MySQL" },
        { cmd: "postgres", service: "postgresql", name: "PostgreSQL" },
        { cmd: "mongod", service: "mongod", name: "MongoDB" },
        { cmd: "redis-server", service: "redis", name: "Redis" },
      ];

      for (const db of databases) {
        try {
          await execAsync(`which ${db.cmd}`);
          const { stdout: status } = await execAsync(
            `systemctl is-active ${db.service} 2>/dev/null`
          ).catch(() => ({ stdout: "inactive" }));

          const app = {
            id: `${db.service}-database`,
            name: db.name,
            type: "database",
            status: status.includes("active") ? "running" : "stopped",
            service: db.service,
            version: await this.getVersion(`${db.cmd} --version`),
          };

          this.applicationCache.set(app.id, app);
        } catch (error) {
          // Database not found
        }
      }
    } catch (error) {
      console.error("Error finding databases:", error);
    }
  }

  async findPM2Processes() {
    try {
      const { stdout } = await execAsync(
        "pm2 list --no-color 2>/dev/null"
      ).catch(() => ({ stdout: "" }));
      if (stdout.includes("App name")) {
        const lines = stdout.split("\n").filter((line) => line.includes("│"));

        for (const line of lines) {
          const parts = line.split("│").map((part) => part.trim());
          if (parts.length >= 6 && parts[1] && parts[1] !== "App name") {
            const app = {
              id: `pm2-${parts[1]}`,
              name: parts[1],
              type: "nodejs",
              status: parts[3] === "online" ? "running" : "stopped",
              pm2: true,
              restarts: parts[4],
              uptime: parts[5],
              cpu: parts[6],
              memory: parts[7],
            };

            this.applicationCache.set(app.id, app);
          }
        }
      }
    } catch (error) {
      console.error("Error finding PM2 processes:", error);
    }
  }

  async findSystemServices() {
    try {
      const { stdout } = await execAsync(
        "systemctl list-units --type=service --state=active --no-pager --no-legend 2>/dev/null | head -10"
      ).catch(() => ({ stdout: "" }));
      const services = stdout
        .trim()
        .split("\n")
        .filter((line) => line);

      for (const service of services) {
        const parts = service.trim().split(/\s+/);
        const serviceName = parts[0];

        if (
          serviceName &&
          !serviceName.includes("system-") &&
          !serviceName.includes("user@")
        ) {
          const app = {
            id: `service-${serviceName}`,
            name: serviceName.replace(".service", ""),
            type: "service",
            status: "running",
            service: serviceName,
          };

          this.applicationCache.set(app.id, app);
        }
      }
    } catch (error) {
      console.error("Error finding system services:", error);
    }
  }

  async checkNodeAppStatus(appDir, packageData) {
    try {
      // Check if there's a process running from this directory
      const { stdout } = await execAsync(
        `ps aux | grep "${appDir}" | grep -v grep`
      ).catch(() => ({ stdout: "" }));
      return stdout.trim() ? "running" : "stopped";
    } catch (error) {
      return "unknown";
    }
  }

  async checkPythonAppStatus(appDir) {
    try {
      const { stdout } = await execAsync(
        `ps aux | grep python | grep "${appDir}" | grep -v grep`
      ).catch(() => ({ stdout: "" }));
      return stdout.trim() ? "running" : "stopped";
    } catch (error) {
      return "unknown";
    }
  }

  async findPythonFiles(appDir) {
    try {
      const { stdout } = await execAsync(
        `find "${appDir}" -name "*.py" -type f | head -20`
      ).catch(() => ({ stdout: "" }));
      return stdout
        .trim()
        .split("\n")
        .filter((line) => line)
        .map((file) => path.basename(file));
    } catch (error) {
      return [];
    }
  }

  async getVersion(command) {
    try {
      const { stdout } = await execAsync(command);
      return stdout.trim().split("\n")[0];
    } catch (error) {
      return "unknown";
    }
  }

  groupApplicationsByType(applications) {
    const grouped = {};

    applications.forEach((app) => {
      if (!grouped[app.type]) {
        grouped[app.type] = {
          count: 0,
          running: 0,
          stopped: 0,
          applications: [],
        };
      }

      grouped[app.type].count++;
      if (app.status === "running") {
        grouped[app.type].running++;
      } else {
        grouped[app.type].stopped++;
      }
      grouped[app.type].applications.push(app);
    });

    return grouped;
  }

  // Get application details
  async getApplicationDetails(appId) {
    return this.applicationCache.get(appId) || null;
  }

  // Force rescan
  async rescan() {
    this.lastScan = 0;
    return await this.collect();
  }
}

module.exports = new ApplicationCollector();
