const si = require("systeminformation");
const os = require("os");

class SystemCollector {
  constructor() {
    this.cache = {
      staticInfo: null,
      lastUpdate: 0,
    };
  }

  async getStaticInfo() {
    // Cache static info for 1 hour
    if (this.cache.staticInfo && Date.now() - this.cache.lastUpdate < 3600000) {
      return this.cache.staticInfo;
    }

    try {
      const [cpu, osInfo, system] = await Promise.all([
        si.cpu(),
        si.osInfo(),
        si.system(),
      ]);

      this.cache.staticInfo = {
        cpu: {
          manufacturer: cpu.manufacturer,
          brand: cpu.brand,
          cores: cpu.cores,
          physicalCores: cpu.physicalCores,
          speed: cpu.speed,
        },
        os: {
          platform: osInfo.platform,
          distro: osInfo.distro,
          release: osInfo.release,
          kernel: osInfo.kernel,
          arch: osInfo.arch,
          hostname: osInfo.hostname,
        },
        system: {
          manufacturer: system.manufacturer,
          model: system.model,
          version: system.version,
        },
      };
      this.cache.lastUpdate = Date.now();
    } catch (error) {
      console.error("Error getting static info:", error);
      this.cache.staticInfo = {
        cpu: { cores: os.cpus().length },
        os: {
          platform: os.platform(),
          hostname: os.hostname(),
          arch: os.arch(),
        },
        system: {},
      };
    }

    return this.cache.staticInfo;
  }

  async collect() {
    try {
      const staticInfo = await this.getStaticInfo();

      const [currentLoad, memData, fsSize, networkStats, uptimeData] =
        await Promise.all([
          si.currentLoad(),
          si.mem(),
          si.fsSize(),
          si.networkStats(),
          si.time(),
        ]);

      // Calculate uptime
      const uptimeSeconds = os.uptime();
      const uptimeString = this.formatUptime(uptimeSeconds);

      // Process filesystem data
      const diskUsage = fsSize.reduce(
        (acc, disk) => {
          if (disk.mount === "/" || disk.mount === "C:" || disk.size > 0) {
            acc.total += disk.size || 0;
            acc.used += disk.used || 0;
            acc.available += disk.available || 0;
          }
          return acc;
        },
        { total: 0, used: 0, available: 0 }
      );

      // Calculate disk usage percentage
      diskUsage.percentage =
        diskUsage.total > 0
          ? Math.round((diskUsage.used / diskUsage.total) * 100)
          : 0;

      // Process network data
      const networkIO = networkStats.reduce(
        (acc, iface) => {
          if (iface.iface && !iface.iface.includes("lo")) {
            // Skip loopback
            acc.rx += iface.rx_bytes || 0;
            acc.tx += iface.tx_bytes || 0;
          }
          return acc;
        },
        { rx: 0, tx: 0 }
      );

      // Load average (Unix-like systems)
      let loadAverage = [0, 0, 0];
      try {
        loadAverage = os.loadavg();
      } catch (error) {
        // Windows doesn't have load average, use CPU percentage instead
        loadAverage = [
          currentLoad.currentLoad / 100,
          currentLoad.currentLoad / 100,
          currentLoad.currentLoad / 100,
        ];
      }

      return {
        timestamp: Date.now(),
        static: staticInfo,
        cpu: {
          usage: Math.round(currentLoad.currentLoad || 0),
          loadAverage: {
            "1m": Number(loadAverage[0].toFixed(2)),
            "5m": Number(loadAverage[1].toFixed(2)),
            "15m": Number(loadAverage[2].toFixed(2)),
          },
          cores: currentLoad.cpus
            ? currentLoad.cpus.map((cpu) => ({
                load: Math.round(cpu.load || 0),
              }))
            : [],
        },
        memory: {
          total: memData.total,
          used: memData.used,
          free: memData.free,
          available: memData.available,
          percentage: Math.round((memData.used / memData.total) * 100),
          swap: {
            total: memData.swaptotal || 0,
            used: memData.swapused || 0,
            free: memData.swapfree || 0,
          },
        },
        disk: {
          total: diskUsage.total,
          used: diskUsage.used,
          available: diskUsage.available,
          percentage: diskUsage.percentage,
          filesystems: fsSize.map((fs) => ({
            filesystem: fs.fs,
            mount: fs.mount,
            size: fs.size,
            used: fs.used,
            available: fs.available,
            percentage: Math.round((fs.used / fs.size) * 100) || 0,
          })),
        },
        network: {
          interfaces: networkStats.map((iface) => ({
            name: iface.iface,
            rx: iface.rx_bytes || 0,
            tx: iface.tx_bytes || 0,
            speed: iface.speed || null,
          })),
          total: networkIO,
        },
        uptime: {
          seconds: uptimeSeconds,
          formatted: uptimeString,
        },
      };
    } catch (error) {
      console.error("System collection error:", error);
      return {
        timestamp: Date.now(),
        error: error.message,
        cpu: { usage: 0, loadAverage: { "1m": 0, "5m": 0, "15m": 0 } },
        memory: { total: 0, used: 0, percentage: 0 },
        disk: { total: 0, used: 0, percentage: 0 },
        network: { total: { rx: 0, tx: 0 } },
        uptime: { seconds: 0, formatted: "0s" },
      };
    }
  }

  formatUptime(seconds) {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);

    const parts = [];
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0) parts.push(`${hours}h`);
    if (minutes > 0) parts.push(`${minutes}m`);
    if (secs > 0 || parts.length === 0) parts.push(`${secs}s`);

    return parts.join(" ");
  }

  // Helper method to format bytes
  formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
  }
}

module.exports = new SystemCollector();
