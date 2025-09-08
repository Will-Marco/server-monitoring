class ServerMonitorDashboard {
  constructor() {
    this.ws = null;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 5;
    this.reconnectInterval = 3000;
    this.currentTab = "applications";
    this.data = {};
    this.charts = {};
    this.alertThresholds = {
      cpu: 80,
      memory: 85,
      disk: 90,
    };

    this.init();
  }

  init() {
    this.initializeWebSocket();
    this.initializeCharts();
    this.initializeEventListeners();
    this.hideLoadingOverlay();
  }

  initializeWebSocket() {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}`;

    try {
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        console.log("WebSocket connected");
        this.updateConnectionStatus("connected");
        this.reconnectAttempts = 0;
        this.hideLoadingOverlay();
      };

      this.ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          if (message.type === "data") {
            this.handleDataUpdate(message.payload);
          }
        } catch (error) {
          console.error("Error parsing WebSocket message:", error);
        }
      };

      this.ws.onclose = () => {
        console.log("WebSocket disconnected");
        this.updateConnectionStatus("disconnected");
        this.attemptReconnect();
      };

      this.ws.onerror = (error) => {
        console.error("WebSocket error:", error);
        this.updateConnectionStatus("disconnected");
      };
    } catch (error) {
      console.error("Failed to initialize WebSocket:", error);
      this.updateConnectionStatus("disconnected");
      this.attemptReconnect();
    }
  }

  attemptReconnect() {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      console.log(
        `Attempting to reconnect... (${this.reconnectAttempts}/${this.maxReconnectAttempts})`
      );

      setTimeout(() => {
        this.initializeWebSocket();
      }, this.reconnectInterval);
    } else {
      console.log("Max reconnection attempts reached");
      this.showAlert("Connection lost. Please refresh the page.", "error");
    }
  }

  updateConnectionStatus(status) {
    const statusElement = document.getElementById("connectionStatus");
    statusElement.textContent =
      status === "connected" ? "Connected" : "Disconnected";
    statusElement.className = `connection-status ${status}`;
  }

  handleDataUpdate(data) {
    this.data = data;
    this.updateLastUpdateTime();
    this.updateSystemMetrics(data.system);
    this.updateCharts(data.system);
    this.updateApplications(data.applications);
    this.updateProcesses(data.processes);
    this.updateSystemInfo(data.system);
    this.checkAlerts(data.system);
  }

  updateLastUpdateTime() {
    const now = new Date();
    const timeString = now.toLocaleTimeString();
    document.getElementById(
      "lastUpdate"
    ).textContent = `Last update: ${timeString}`;
  }

  updateSystemMetrics(systemData) {
    if (!systemData) return;

    // CPU
    const cpuUsage = systemData.cpu?.usage || 0;
    document.getElementById("cpuValue").textContent = Math.round(cpuUsage);
    this.updateProgressBar("cpuProgress", cpuUsage);
    document.getElementById("loadAverage").textContent =
      systemData.cpu?.loadAverage?.["1m"] || "0.00";

    // Memory
    const memoryPercent = systemData.memory?.percentage || 0;
    document.getElementById("memoryValue").textContent = memoryPercent;
    this.updateProgressBar("memoryProgress", memoryPercent);
    document.getElementById("memoryUsed").textContent = this.formatBytes(
      systemData.memory?.used || 0
    );
    document.getElementById("memoryTotal").textContent = this.formatBytes(
      systemData.memory?.total || 0
    );

    // Disk
    const diskPercent = systemData.disk?.percentage || 0;
    document.getElementById("diskValue").textContent = diskPercent;
    this.updateProgressBar("diskProgress", diskPercent);
    document.getElementById("diskUsed").textContent = this.formatBytes(
      systemData.disk?.used || 0
    );
    document.getElementById("diskFree").textContent = this.formatBytes(
      systemData.disk?.available || 0
    );

    // Uptime
    document.getElementById("uptimeValue").textContent =
      systemData.uptime?.formatted || "0s";
  }

  updateProgressBar(elementId, percentage) {
    const progressBar = document.getElementById(elementId);
    if (!progressBar) return;

    progressBar.style.width = `${Math.min(percentage, 100)}%`;

    // Update color based on percentage
    progressBar.className = "progress-fill";
    if (percentage > 90) {
      progressBar.classList.add("danger");
    } else if (percentage > 75) {
      progressBar.classList.add("warning");
    }
  }

  initializeCharts() {
    // CPU Chart
    const cpuCtx = document.getElementById("cpuChart").getContext("2d");
    this.charts.cpu = new Chart(cpuCtx, {
      type: "line",
      data: {
        labels: [],
        datasets: [
          {
            label: "CPU Usage (%)",
            data: [],
            borderColor: "#667eea",
            backgroundColor: "rgba(102, 126, 234, 0.1)",
            borderWidth: 2,
            fill: true,
            tension: 0.4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: {
            beginAtZero: true,
            max: 100,
            ticks: {
              callback: function (value) {
                return value + "%";
              },
            },
          },
        },
        plugins: {
          legend: {
            display: false,
          },
        },
      },
    });

    // Memory Chart
    const memoryCtx = document.getElementById("memoryChart").getContext("2d");
    this.charts.memory = new Chart(memoryCtx, {
      type: "line",
      data: {
        labels: [],
        datasets: [
          {
            label: "Memory Usage (%)",
            data: [],
            borderColor: "#764ba2",
            backgroundColor: "rgba(118, 75, 162, 0.1)",
            borderWidth: 2,
            fill: true,
            tension: 0.4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: {
            beginAtZero: true,
            max: 100,
            ticks: {
              callback: function (value) {
                return value + "%";
              },
            },
          },
        },
        plugins: {
          legend: {
            display: false,
          },
        },
      },
    });
  }

  updateCharts(systemData) {
    if (!systemData) return;

    const now = new Date().toLocaleTimeString();
    const maxDataPoints = 20;

    // Update CPU chart
    if (this.charts.cpu) {
      const cpuData = this.charts.cpu.data;
      cpuData.labels.push(now);
      cpuData.datasets[0].data.push(systemData.cpu?.usage || 0);

      if (cpuData.labels.length > maxDataPoints) {
        cpuData.labels.shift();
        cpuData.datasets[0].data.shift();
      }

      this.charts.cpu.update("none");
    }

    // Update Memory chart
    if (this.charts.memory) {
      const memoryData = this.charts.memory.data;
      memoryData.labels.push(now);
      memoryData.datasets[0].data.push(systemData.memory?.percentage || 0);

      if (memoryData.labels.length > maxDataPoints) {
        memoryData.labels.shift();
        memoryData.datasets[0].data.shift();
      }

      this.charts.memory.update("none");
    }
  }

  updateApplications(applicationsData) {
    if (!applicationsData) return;

    const appsGrid = document.getElementById("appsGrid");
    const appsBadge = document.getElementById("appsBadge");
    const appCount = document.getElementById("appCount");

    appsBadge.textContent = applicationsData.total || 0;
    appCount.textContent = applicationsData.total || 0;

    if (
      !applicationsData.applications ||
      applicationsData.applications.length === 0
    ) {
      appsGrid.innerHTML =
        '<div class="no-data">No applications discovered</div>';
      return;
    }

    appsGrid.innerHTML = applicationsData.applications
      .map(
        (app) => `
            <div class="app-card">
                <div class="app-header">
                    <h4 class="app-name">${app.name}</h4>
                    <span class="app-type">${app.type}</span>
                </div>
                <div class="app-status">
                    <span class="status-indicator ${app.status}"></span>
                    <span>${app.status}</span>
                </div>
                <div class="app-details">
                    ${app.version ? `<div>Version: ${app.version}</div>` : ""}
                    ${app.path ? `<div>Path: ${app.path}</div>` : ""}
                    ${
                      app.ports && app.ports.length > 0
                        ? `<div>Ports: ${app.ports.join(", ")}</div>`
                        : ""
                    }
                    ${app.service ? `<div>Service: ${app.service}</div>` : ""}
                </div>
            </div>
        `
      )
      .join("");
  }

  updateProcesses(processesData) {
    if (!processesData) return;

    const processesBadge = document.getElementById("processesBadge");
    const processesTableBody = document.getElementById("processesTableBody");
    const processCount = document.getElementById("processCount");

    processesBadge.textContent = processesData.filtered || 0;
    processCount.textContent = processesData.total || 0;

    if (!processesData.processes || processesData.processes.length === 0) {
      processesTableBody.innerHTML =
        '<tr><td colspan="7" class="no-data">No processes found</td></tr>';
      return;
    }

    const filter = document.getElementById("processFilter").value;
    let filteredProcesses = processesData.processes;

    if (filter !== "all") {
      filteredProcesses = processesData.processes.filter(
        (proc) => proc.type === filter
      );
    }

    processesTableBody.innerHTML = filteredProcesses
      .slice(0, 50)
      .map(
        (proc) => `
            <tr>
                <td>${proc.pid}</td>
                <td>${proc.name}</td>
                <td><span class="process-type ${proc.type}">${
          proc.type
        }</span></td>
                <td>${proc.cpu.toFixed(1)}%</td>
                <td>${
                  proc.memoryFormatted || this.formatBytes(proc.memory)
                }</td>
                <td>${proc.state || "unknown"}</td>
                <td class="command-cell" title="${proc.command}">${
          proc.command
        }</td>
            </tr>
        `
      )
      .join("");
  }

  updateSystemInfo(systemData) {
    if (!systemData || !systemData.static) return;

    // Hardware Info
    const hardwareInfo = document.getElementById("hardwareInfo");
    if (systemData.static.cpu) {
      hardwareInfo.innerHTML = `
                <div class="info-item">
                    <span>Processor:</span>
                    <span>${systemData.static.cpu.brand || "Unknown"}</span>
                </div>
                <div class="info-item">
                    <span>Cores:</span>
                    <span>${systemData.static.cpu.cores || "Unknown"}</span>
                </div>
                <div class="info-item">
                    <span>Speed:</span>
                    <span>${systemData.static.cpu.speed || "Unknown"} GHz</span>
                </div>
            `;
    }

    // OS Info
    const osInfo = document.getElementById("osInfo");
    if (systemData.static.os) {
      osInfo.innerHTML = `
                <div class="info-item">
                    <span>Platform:</span>
                    <span>${systemData.static.os.platform || "Unknown"}</span>
                </div>
                <div class="info-item">
                    <span>Distribution:</span>
                    <span>${systemData.static.os.distro || "Unknown"}</span>
                </div>
                <div class="info-item">
                    <span>Version:</span>
                    <span>${systemData.static.os.release || "Unknown"}</span>
                </div>
                <div class="info-item">
                    <span>Hostname:</span>
                    <span>${systemData.static.os.hostname || "Unknown"}</span>
                </div>
                <div class="info-item">
                    <span>Architecture:</span>
                    <span>${systemData.static.os.arch || "Unknown"}</span>
                </div>
            `;
    }

    // Network Info
    const networkInfo = document.getElementById("networkInfo");
    if (systemData.network && systemData.network.interfaces) {
      networkInfo.innerHTML = systemData.network.interfaces
        .slice(0, 5)
        .map(
          (iface) => `
                <div class="info-item">
                    <span>${iface.name}:</span>
                    <span>↓${this.formatBytes(iface.rx)} ↑${this.formatBytes(
            iface.tx
          )}</span>
                </div>
            `
        )
        .join("");
    }

    // Storage Info
    const storageInfo = document.getElementById("storageInfo");
    if (systemData.disk && systemData.disk.filesystems) {
      storageInfo.innerHTML = systemData.disk.filesystems
        .slice(0, 5)
        .map(
          (fs) => `
                <div class="info-item">
                    <span>${fs.mount}:</span>
                    <span>${this.formatBytes(fs.used)} / ${this.formatBytes(
            fs.size
          )} (${fs.percentage}%)</span>
                </div>
            `
        )
        .join("");
    }
  }

  checkAlerts(systemData) {
    if (!systemData) return;

    const alerts = [];

    // CPU Alert
    if (systemData.cpu && systemData.cpu.usage > this.alertThresholds.cpu) {
      alerts.push({
        type: "warning",
        message: `High CPU usage: ${systemData.cpu.usage.toFixed(1)}%`,
      });
    }

    // Memory Alert
    if (
      systemData.memory &&
      systemData.memory.percentage > this.alertThresholds.memory
    ) {
      alerts.push({
        type: "warning",
        message: `High memory usage: ${systemData.memory.percentage}%`,
      });
    }

    // Disk Alert
    if (
      systemData.disk &&
      systemData.disk.percentage > this.alertThresholds.disk
    ) {
      alerts.push({
        type: "error",
        message: `Low disk space: ${systemData.disk.percentage}% used`,
      });
    }

    // Show alerts
    alerts.forEach((alert) => {
      this.showAlert(alert.message, alert.type);
    });
  }

  initializeEventListeners() {
    // Tab switching
    document.querySelectorAll(".tab-button").forEach((button) => {
      button.addEventListener("click", (e) => {
        this.switchTab(e.target.dataset.tab);
      });
    });

    // Process filter
    document.getElementById("processFilter").addEventListener("change", () => {
      if (this.data.processes) {
        this.updateProcesses(this.data.processes);
      }
    });

    // Refresh applications
    document.getElementById("refreshApps").addEventListener("click", () => {
      this.refreshApplications();
    });
  }

  switchTab(tabName) {
    // Update tab buttons
    document.querySelectorAll(".tab-button").forEach((btn) => {
      btn.classList.remove("active");
    });
    document.querySelector(`[data-tab="${tabName}"]`).classList.add("active");

    // Update tab content
    document.querySelectorAll(".tab-content").forEach((content) => {
      content.classList.remove("active");
    });
    document.getElementById(`${tabName}Tab`).classList.add("active");

    this.currentTab = tabName;
  }

  refreshApplications() {
    // Send refresh request to server
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "refresh_apps" }));
    }
  }

  showAlert(message, type = "info", duration = 5000) {
    const alertsContainer = document.getElementById("alertsContainer");
    const alertId = Date.now();

    const alertElement = document.createElement("div");
    alertElement.className = `alert ${type}`;
    alertElement.innerHTML = `
            <div>${message}</div>
            <button onclick="this.parentElement.remove()" style="float: right; background: none; border: none; font-size: 1.2rem; cursor: pointer;">&times;</button>
        `;

    alertsContainer.appendChild(alertElement);

    setTimeout(() => {
      if (alertElement.parentElement) {
        alertElement.remove();
      }
    }, duration);
  }

  formatBytes(bytes, decimals = 2) {
    if (!bytes || bytes === 0) return "0 B";

    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ["B", "KB", "MB", "GB", "TB"];

    const i = Math.floor(Math.log(bytes) / Math.log(k));

    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
  }

  hideLoadingOverlay() {
    const overlay = document.getElementById("loadingOverlay");
    if (overlay) {
      overlay.style.display = "none";
    }
  }

  showLoadingOverlay() {
    const overlay = document.getElementById("loadingOverlay");
    if (overlay) {
      overlay.style.display = "flex";
    }
  }
}

// Initialize the dashboard when the page loads
document.addEventListener("DOMContentLoaded", () => {
  new ServerMonitorDashboard();
});
