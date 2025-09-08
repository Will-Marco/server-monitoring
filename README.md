# 🚀 Server Monitor - Ultra-Lightweight Real-time Dashboard

> A production-ready, ultra-lightweight server monitoring tool that provides real-time insights into system performance, running applications, and processes through a beautiful web dashboard.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D14.0.0-brightgreen)](https://nodejs.org/)
[![Size](https://img.shields.io/badge/size-%3C30MB-green)](https://github.com/Will-Marco/server-monitoring)
[![Memory](https://img.shields.io/badge/memory-%3C50MB-green)](https://github.com/Will-Marco/server-monitoring)

## ✨ Features

### 🖥️ **System Monitoring**

- **Real-time CPU usage** with load averages
- **Memory utilization** (used/total/percentage)
- **Disk space monitoring** across all filesystems
- **Network I/O statistics** for all interfaces
- **System uptime** and process counts

### 📱 **Application Discovery**

- **Auto-detect Node.js applications** (package.json, PM2 processes)
- **Python applications** (requirements.txt, virtual environments)
- **Docker containers** (if Docker is available)
- **Web servers** (nginx, apache configurations)
- **Databases** (MySQL, PostgreSQL, MongoDB, Redis)
- **System services** and custom applications

### ⚙️ **Process Management**

- **Intelligent filtering** (CPU > 0% or Memory > 50MB)
- **Process grouping** by application type
- **Real-time metrics** (CPU%, memory usage, PID, status)
- **Port usage detection** and service identification
- **Command line visibility** for debugging

### 📊 **Real-time Dashboard**

- **Modern, responsive design** works on all devices
- **Live charts** showing CPU and memory trends
- **WebSocket-powered** real-time updates (5-second intervals)
- **Tabbed interface** for applications, processes, and system info
- **Alert system** for threshold breaches
- **Professional UI** with smooth animations

## 🚀 Quick Start

### Option 1: One-Command Installation (Linux/macOS)

```bash
# Download and install
curl -sSL https://raw.githubusercontent.com/Will-Marco/server-monitoring/main/install.sh | bash

# Or with wget
wget -qO- https://raw.githubusercontent.com/Will-Marco/server-monitoring/main/install.sh | bash
```

### Option 2: Manual Installation

```bash
# Clone the repository
git clone https://github.com/Will-Marco/server-monitoring.git
cd server-monitoring

# Install dependencies
npm install

# Start the server
npm start
```

### Option 3: Docker Deployment

```bash
# Using Docker Compose (Recommended)
docker-compose up -d

# Or using Docker directly
docker build -t server-monitor .
docker run -d -p 3000:3000 --name server-monitor server-monitor
```

### Option 4: Windows Installation

```powershell
# Run PowerShell as Administrator
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
.\install.ps1
```

## 📋 Requirements

### System Requirements

- **Node.js** 14.0.0 or higher
- **NPM** 6.0.0 or higher
- **Operating System**: Linux, macOS, or Windows
- **Memory**: Minimum 128MB RAM
- **Disk Space**: Less than 30MB

### Network Requirements

- **Port 3000** (default, configurable)
- **Outbound internet** for CDN resources (Chart.js)

## 🔧 Configuration

### Environment Variables

```bash
# Port configuration
export PORT=3000

# Production mode
export NODE_ENV=production

# Custom configuration
export MONITOR_INTERVAL=5000  # Update interval in milliseconds
```

### Configuration File

Create `config.json` for advanced settings:

```json
{
  "port": 3000,
  "updateInterval": 5000,
  "alerts": {
    "cpu": 80,
    "memory": 85,
    "disk": 90
  },
  "security": {
    "enableAuth": false,
    "username": "admin",
    "password": "password"
  }
}
```

## 📁 Project Structure

```
server-monitoring/
├── server.js                 # Main Express server (183 lines)
├── collectors/
│   ├── system.js             # System metrics collection (223 lines)
│   ├── processes.js          # Process monitoring (279 lines)
│   └── applications.js       # Application discovery (423 lines)
├── public/
│   ├── index.html            # Dashboard interface (267 lines)
│   ├── style.css             # Responsive styling (675 lines)
│   └── app.js               # Frontend JavaScript (597 lines)
├── install.sh               # Linux/macOS installation (508 lines)
├── install.ps1             # Windows installation
├── docker-compose.yml       # Docker deployment
├── Dockerfile              # Container definition
├── package.json             # Dependencies & metadata
└── README.md               # Documentation
```

## 🐳 Docker Deployment

### Basic Docker Compose

```yaml
version: "3.8"
services:
  server-monitor:
    image: server-monitor:latest
    ports:
      - "3000:3000"
    environment:
      - NODE_ENV=production
    volumes:
      - /proc:/host/proc:ro
      - /sys:/host/sys:ro
    restart: unless-stopped
```

### Production Docker Compose

```bash
# Start with basic monitoring
docker-compose up -d

# Start with reverse proxy (Traefik)
docker-compose --profile proxy up -d

# Scale for high availability
docker-compose up -d --scale server-monitor=3
```

## 🔧 Service Management

### Linux (systemd)

```bash
# Start service
sudo systemctl start server-monitor

# Stop service
sudo systemctl stop server-monitor

# Restart service
sudo systemctl restart server-monitor

# Check status
sudo systemctl status server-monitor

# View logs
sudo journalctl -u server-monitor -f
```

### macOS (launchd)

```bash
# Start service
sudo launchctl load /Library/LaunchDaemons/com.servermonitor.plist

# Stop service
sudo launchctl unload /Library/LaunchDaemons/com.servermonitor.plist

# View logs
tail -f /var/log/server-monitor.log
```

### Windows (Service)

```powershell
# Start service
Start-Service -Name ServerMonitor

# Stop service
Stop-Service -Name ServerMonitor

# Check status
Get-Service -Name ServerMonitor

# View logs
Get-EventLog -LogName Application -Source ServerMonitor
```

## 📊 API Endpoints

### REST API

```bash
# Get current system data
GET /api/system

# Health check
GET /health

# Serve dashboard
GET /
```

### WebSocket API

```javascript
// Connect to WebSocket
const ws = new WebSocket("ws://localhost:3000");

// Listen for real-time data
ws.onmessage = (event) => {
  const data = JSON.parse(event.data);
  console.log("System data:", data);
};
```

## 🛡️ Security Considerations

### Network Security

```bash
# Restrict access to local network
iptables -A INPUT -p tcp --dport 3000 -s 192.168.1.0/24 -j ACCEPT
iptables -A INPUT -p tcp --dport 3000 -j DROP
```

### Reverse Proxy Setup (nginx)

```nginx
server {
    listen 80;
    server_name monitor.yourdomain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # WebSocket support
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

## 🔍 Troubleshooting

### Common Issues

#### 1. **Port Already in Use**

```bash
# Find process using port 3000
lsof -i :3000
# or
netstat -tulpn | grep 3000

# Kill the process
kill -9 <PID>
```

#### 2. **Permission Denied (Linux)**

```bash
# Fix permissions
sudo chown -R $USER:$USER /opt/server-monitor
sudo chmod +x /opt/server-monitor/server.js
```

#### 3. **WebSocket Connection Failed**

```bash
# Check firewall
sudo ufw status
sudo ufw allow 3000

# Check service status
sudo systemctl status server-monitor
```

#### 4. **High Memory Usage**

```bash
# Monitor memory usage
ps aux | grep node
top -p $(pgrep -f server-monitor)

# Restart service
sudo systemctl restart server-monitor
```

### Debug Mode

```bash
# Enable debug logging
export DEBUG=server-monitor:*
npm start

# Or with systemd
sudo systemctl edit server-monitor
# Add:
# [Service]
# Environment=DEBUG=server-monitor:*
```

## 📈 Performance Optimization

### Production Settings

```bash
# Set production environment
export NODE_ENV=production

# Optimize memory usage
export NODE_OPTIONS="--max-old-space-size=512"

# Enable clustering
export UV_THREADPOOL_SIZE=4
```

### Monitoring Performance

```bash
# Check resource usage
htop
iotop
netstat -i

# Application metrics
curl http://localhost:3000/health
```

## 🔄 Updates and Maintenance

### Update Application

```bash
# Backup current installation
cp -r /opt/server-monitor /opt/server-monitor.backup

# Pull latest version
git pull origin main
npm install --production

# Restart service
sudo systemctl restart server-monitor
```

### Log Rotation

```bash
# Setup logrotate (Linux)
sudo tee /etc/logrotate.d/server-monitor > /dev/null <<EOF
/var/log/server-monitor.log {
    daily
    missingok
    rotate 7
    compress
    notifempty
    create 0644 monitor monitor
    postrotate
        systemctl reload server-monitor
    endscript
}
EOF
```

## 🤝 Contributing

1. **Fork** the [repository](https://github.com/Will-Marco/server-monitoring)
2. **Create** a feature branch (`git checkout -b feature/amazing-feature`)
3. **Commit** your changes (`git commit -m 'Add amazing feature'`)
4. **Push** to the branch (`git push origin feature/amazing-feature`)
5. **Open** a Pull Request

## 📝 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support

- **Documentation**: [Wiki](https://github.com/Will-Marco/server-monitoring/wiki)
- **Issues**: [GitHub Issues](https://github.com/Will-Marco/server-monitoring/issues)
- **Discussions**: [GitHub Discussions](https://github.com/Will-Marco/server-monitoring/discussions)

## 🙏 Acknowledgments

- [systeminformation](https://github.com/sebhildebrandt/systeminformation) - System information library
- [Chart.js](https://www.chartjs.org/) - Beautiful charts
- [Express.js](https://expressjs.com/) - Web framework
- [WebSocket](https://github.com/websockets/ws) - Real-time communication

---

**Made with ❤️ by [Firdavs Abdiazizov](https://github.com/Will-Marco) for system administrators and developers worldwide**
