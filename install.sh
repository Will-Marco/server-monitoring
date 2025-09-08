#!/bin/bash

# Server Monitor Installation Script for Linux/macOS
# This script installs and configures the server monitoring tool

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
INSTALL_DIR="/opt/server-monitor"
SERVICE_NAME="server-monitor"
SERVICE_PORT=${PORT:-3000}
SERVICE_USER="monitor"

# Functions
print_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

install_system_nodejs() {
    print_info "Installing system-wide Node.js..."
    
    # Detect Linux distribution
    if [[ -f /etc/os-release ]]; then
        . /etc/os-release
        DISTRO=$ID
    else
        DISTRO="unknown"
    fi
    
    case $DISTRO in
        ubuntu|debian)
            print_info "Detected Ubuntu/Debian system"
            # Install Node.js 20.x (LTS)
            curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
            sudo apt-get install -y nodejs
            ;;
        centos|rhel|fedora)
            print_info "Detected RedHat/CentOS/Fedora system"
            curl -fsSL https://rpm.nodesource.com/setup_20.x | sudo bash -
            sudo yum install -y nodejs npm
            ;;
        arch)
            print_info "Detected Arch Linux system"
            sudo pacman -S --noconfirm nodejs npm
            ;;
        *)
            print_warning "Unknown distribution, trying generic installation..."
            # Try to use system package manager
            if command -v apt-get &> /dev/null; then
                sudo apt-get update
                sudo apt-get install -y nodejs npm
            elif command -v yum &> /dev/null; then
                sudo yum install -y nodejs npm
            elif command -v pacman &> /dev/null; then
                sudo pacman -S --noconfirm nodejs npm
            else
                print_error "Could not install Node.js automatically"
                print_info "Please install Node.js 18+ manually and run this script again"
                exit 1
            fi
            ;;
    esac
    
    # Verify installation
    if command -v node &> /dev/null && command -v npm &> /dev/null; then
        print_success "Node.js $(node -v) installed successfully"
    else
        print_error "Node.js installation failed"
        exit 1
    fi
}

check_requirements() {
    print_info "Checking system requirements..."
    
    # Check if running as root
    if [[ $EUID -eq 0 ]]; then
        print_warning "Running as root. This is not recommended for production."
    fi
    
    # Check Node.js
    if ! command -v node &> /dev/null; then
        print_warning "Node.js is not installed system-wide."
        print_info "Installing Node.js automatically..."
        install_system_nodejs
    else
        # Check if it's accessible system-wide (not just user-specific like NVM)
        SYSTEM_NODE=$(sudo which node 2>/dev/null || echo "")
        if [[ -z "$SYSTEM_NODE" || "$SYSTEM_NODE" == *".nvm"* ]]; then
            print_warning "Node.js is only available for current user (NVM). Installing system-wide version..."
            install_system_nodejs
        fi
    fi
    
    # Check Node.js version
    NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
    if [ "$NODE_VERSION" -lt 14 ]; then
        print_error "Node.js version 14 or higher is required. Current version: $(node -v)"
        print_info "Installing newer Node.js version..."
        install_system_nodejs
    fi
    
    # Check npm
    if ! command -v npm &> /dev/null; then
        print_error "npm is not installed. Please install npm."
        exit 1
    fi
    
    print_success "System requirements met!"
}

create_user() {
    if id "$SERVICE_USER" &>/dev/null; then
        print_info "User $SERVICE_USER already exists"
        # Check if user has problematic home directory
        USER_HOME=$(getent passwd $SERVICE_USER | cut -d: -f6)
        if [[ "$USER_HOME" == "/home/$SERVICE_USER" ]] && [[ ! -d "$USER_HOME" ]]; then
            print_info "Fixing user home directory for $SERVICE_USER..."
            sudo usermod -d /var/lib/$SERVICE_USER $SERVICE_USER 2>/dev/null || true
        fi
    else
        print_info "Creating user $SERVICE_USER..."
        if [[ "$OSTYPE" == "darwin"* ]]; then
            # macOS
            sudo dscl . -create /Users/$SERVICE_USER
            sudo dscl . -create /Users/$SERVICE_USER UserShell /bin/false
            sudo dscl . -create /Users/$SERVICE_USER RealName "Server Monitor"
            sudo dscl . -create /Users/$SERVICE_USER UniqueID 1001
            sudo dscl . -create /Users/$SERVICE_USER PrimaryGroupID 1000
        else
            # Linux - create system user without home directory
            sudo useradd -r -s /bin/false -M -d /var/lib/$SERVICE_USER $SERVICE_USER || true
        fi
        print_success "User $SERVICE_USER created"
    fi
}

install_application() {
    print_info "Installing Server Monitor to $INSTALL_DIR..."
    
    # Clean existing installation if it exists
    if [ -d "$INSTALL_DIR" ]; then
        print_info "Removing existing installation..."
        sudo rm -rf $INSTALL_DIR
    fi
    
    # Create temporary directory for installation
    TEMP_DIR="/tmp/server-monitor-install-$$"
    print_info "Using temporary directory: $TEMP_DIR"
    
    # Copy files to temp directory
    cp -r . $TEMP_DIR/
    cd $TEMP_DIR
    
    # Install dependencies in temp directory (with current user permissions)
    print_info "Installing dependencies in temporary location..."
    npm install --production --no-audit --no-fund
    
    if [ $? -ne 0 ]; then
        print_error "Failed to install dependencies"
        rm -rf $TEMP_DIR
        exit 1
    fi
    
    print_success "Dependencies installed successfully!"
    
    # Now move everything to final location
    print_info "Moving installation to $INSTALL_DIR..."
    sudo mkdir -p $INSTALL_DIR
    sudo cp -r $TEMP_DIR/* $INSTALL_DIR/
    
    # Clean up temp directory
    rm -rf $TEMP_DIR
    
    # Set ownership to service user
    print_info "Setting ownership to $SERVICE_USER..."
    sudo chown -R $SERVICE_USER:$SERVICE_USER $INSTALL_DIR 2>/dev/null || sudo chown -R $SERVICE_USER $INSTALL_DIR
    
    # Ensure proper permissions
    sudo chmod +x $INSTALL_DIR/server.js
    sudo chmod -R 755 $INSTALL_DIR
    
    print_success "Application installed!"
}

create_systemd_service() {
    if [[ "$OSTYPE" == "darwin"* ]]; then
        create_launchd_service
        return
    fi
    
    print_info "Creating systemd service..."
    
    # Get system-wide Node.js path (prefer /usr/bin/node)
    SYSTEM_NODE_PATH=""
    
    # Try common system paths
    for path in /usr/bin/node /usr/local/bin/node /bin/node; do
        if [[ -x "$path" ]]; then
            SYSTEM_NODE_PATH="$path"
            break
        fi
    done
    
    # Fallback to which command
    if [[ -z "$SYSTEM_NODE_PATH" ]]; then
        SYSTEM_NODE_PATH=$(which node 2>/dev/null)
    fi
    
    # Verify node executable exists
    if [[ ! -x "$SYSTEM_NODE_PATH" ]]; then
        print_error "Could not find executable Node.js binary"
        print_info "Available paths:"
        ls -la /usr/bin/node /usr/local/bin/node /bin/node 2>/dev/null || true
        exit 1
    fi
    
    print_info "Using Node.js at: $SYSTEM_NODE_PATH"
    
    # Verify server.js exists
    if [[ ! -f "$INSTALL_DIR/server.js" ]]; then
        print_error "server.js not found at $INSTALL_DIR/server.js"
        exit 1
    fi
    
    # Create systemd service with system paths
    sudo tee /etc/systemd/system/$SERVICE_NAME.service > /dev/null <<EOF
[Unit]
Description=Server Monitor Dashboard
After=network.target network-online.target
Wants=network-online.target
StartLimitIntervalSec=0

[Service]
Type=simple
Restart=always
RestartSec=3
User=$SERVICE_USER
Group=$SERVICE_USER
ExecStart=$SYSTEM_NODE_PATH $INSTALL_DIR/server.js
Environment=NODE_ENV=production
Environment=PORT=$SERVICE_PORT
Environment=PATH=/usr/local/bin:/usr/bin:/bin
Environment=HOME=/var/lib/$SERVICE_USER
WorkingDirectory=$INSTALL_DIR
StandardOutput=journal
StandardError=journal
SyslogIdentifier=$SERVICE_NAME

# Security settings
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$INSTALL_DIR

[Install]
WantedBy=multi-user.target
EOF
    
    # Reload systemd
    sudo systemctl daemon-reload
    
    # Enable service
    sudo systemctl enable $SERVICE_NAME
    
    print_success "Systemd service created and enabled!"
}

create_launchd_service() {
    print_info "Creating launchd service for macOS..."
    
    sudo tee /Library/LaunchDaemons/com.servermonitor.plist > /dev/null <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.servermonitor</string>
    <key>ProgramArguments</key>
    <array>
        <string>$(which node)</string>
        <string>$INSTALL_DIR/server.js</string>
    </array>
    <key>WorkingDirectory</key>
    <string>$INSTALL_DIR</string>
    <key>UserName</key>
    <string>$SERVICE_USER</string>
    <key>KeepAlive</key>
    <true/>
    <key>RunAtLoad</key>
    <true/>
    <key>StandardOutPath</key>
    <string>/var/log/server-monitor.log</string>
    <key>StandardErrorPath</key>
    <string>/var/log/server-monitor.error.log</string>
    <key>EnvironmentVariables</key>
    <dict>
        <key>NODE_ENV</key>
        <string>production</string>
        <key>PORT</key>
        <string>$SERVICE_PORT</string>
    </dict>
</dict>
</plist>
EOF
    
    sudo launchctl load /Library/LaunchDaemons/com.servermonitor.plist
    
    print_success "Launchd service created and loaded!"
}

setup_firewall() {
    print_info "Configuring firewall..."
    
    if command -v ufw &> /dev/null; then
        # Ubuntu/Debian
        sudo ufw allow $SERVICE_PORT/tcp
        print_success "UFW rule added for port $SERVICE_PORT"
    elif command -v firewall-cmd &> /dev/null; then
        # CentOS/RHEL/Fedora
        sudo firewall-cmd --permanent --add-port=$SERVICE_PORT/tcp
        sudo firewall-cmd --reload
        print_success "Firewalld rule added for port $SERVICE_PORT"
    else
        print_warning "No supported firewall found. Please manually open port $SERVICE_PORT"
    fi
}

test_manual_execution() {
    print_info "Testing manual execution..."
    
    # Get the same Node.js path that systemd will use
    SYSTEM_NODE_PATH=""
    for path in /usr/bin/node /usr/local/bin/node /bin/node; do
        if [[ -x "$path" ]]; then
            SYSTEM_NODE_PATH="$path"
            break
        fi
    done
    
    if [[ -z "$SYSTEM_NODE_PATH" ]]; then
        SYSTEM_NODE_PATH=$(which node 2>/dev/null)
    fi
    
    print_info "Testing with Node.js at: $SYSTEM_NODE_PATH"
    
    # Test as service user
    cd $INSTALL_DIR
    print_info "Testing as $SERVICE_USER user..."
    
    # Test with timeout to avoid hanging
    timeout 5 sudo -u $SERVICE_USER $SYSTEM_NODE_PATH server.js &
    TEST_PID=$!
    sleep 2
    
    if kill -0 $TEST_PID 2>/dev/null; then
        print_success "Manual test successful!"
        kill $TEST_PID 2>/dev/null || true
        wait $TEST_PID 2>/dev/null || true
        return 0
    else
        print_error "Manual test failed!"
        print_info "Checking permissions and paths..."
        ls -la $INSTALL_DIR/server.js
        sudo -u $SERVICE_USER id
        return 1
    fi
}

start_service() {
    print_info "Starting Server Monitor service..."
    
    if [[ "$OSTYPE" == "darwin"* ]]; then
        # Service should already be running via launchd
        sleep 2
    else
        # Test manual execution first
        test_manual_execution
        if [ $? -ne 0 ]; then
            print_warning "Manual test failed, but trying systemd service anyway..."
        fi
        
        print_info "Starting systemd service..."
        sudo systemctl start $SERVICE_NAME
        sleep 3
        
        if sudo systemctl is-active --quiet $SERVICE_NAME; then
            print_success "Service started successfully!"
        else
            print_error "Failed to start service. Check logs:"
            sudo journalctl -u $SERVICE_NAME --no-pager -n 10
            print_info ""
            print_info "Manual troubleshooting commands:"
            print_info "  sudo systemctl status $SERVICE_NAME"
            print_info "  sudo journalctl -u $SERVICE_NAME -f"
            print_info "  cd $INSTALL_DIR && sudo -u $SERVICE_USER node server.js"
            exit 1
        fi
    fi
}

show_completion_message() {
    print_success "🚀 Server Monitor installation completed!"
    echo
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    echo -e "${GREEN}✅ Installation Summary:${NC}"
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    echo -e "📍 Installation Directory: ${BLUE}$INSTALL_DIR${NC}"
    echo -e "👤 Service User: ${BLUE}$SERVICE_USER${NC}"
    echo -e "🌐 Dashboard URL: ${BLUE}http://localhost:$SERVICE_PORT${NC}"
    echo -e "🔧 Service Name: ${BLUE}$SERVICE_NAME${NC}"
    echo
    echo -e "${GREEN}🔧 Service Management:${NC}"
    if [[ "$OSTYPE" == "darwin"* ]]; then
        echo "  Start:   sudo launchctl load /Library/LaunchDaemons/com.servermonitor.plist"
        echo "  Stop:    sudo launchctl unload /Library/LaunchDaemons/com.servermonitor.plist"
        echo "  Logs:    tail -f /var/log/server-monitor.log"
    else
        echo "  Start:   sudo systemctl start $SERVICE_NAME"
        echo "  Stop:    sudo systemctl stop $SERVICE_NAME"
        echo "  Restart: sudo systemctl restart $SERVICE_NAME"
        echo "  Status:  sudo systemctl status $SERVICE_NAME"
        echo "  Logs:    sudo journalctl -u $SERVICE_NAME -f"
    fi
    echo
    echo -e "${GREEN}📊 Access your dashboard at: ${BLUE}http://localhost:$SERVICE_PORT${NC}"
    echo -e "${GREEN}📖 For more information, see: ${BLUE}$INSTALL_DIR/README.md${NC}"
    echo
    echo -e "${YELLOW}💡 Manual Installation Alternative:${NC}"
    echo "If automatic installation failed, you can run manually:"
    echo "  cd $INSTALL_DIR"
    echo "  npm install --production"
    echo "  sudo chown -R $SERVICE_USER:$SERVICE_USER $INSTALL_DIR"
    echo "  node server.js"
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
}

# Main installation process
main() {
    echo
    echo "🚀 Server Monitor Installation Script"
    echo "======================================"
    echo
    
    # Parse command line arguments
    while [[ $# -gt 0 ]]; do
        case $1 in
            --port)
                SERVICE_PORT="$2"
                shift 2
                ;;
            --user)
                SERVICE_USER="$2"
                shift 2
                ;;
            --dir)
                INSTALL_DIR="$2"
                shift 2
                ;;
            --help)
                echo "Usage: $0 [OPTIONS]"
                echo "Options:"
                echo "  --port PORT    Set service port (default: 3000)"
                echo "  --user USER    Set service user (default: monitor)"
                echo "  --dir DIR      Set installation directory (default: /opt/server-monitor)"
                echo "  --help         Show this help message"
                exit 0
                ;;
            *)
                print_error "Unknown option: $1"
                echo "Use --help for usage information"
                exit 1
                ;;
        esac
    done
    
    check_requirements
    create_user
    install_application
    create_systemd_service
    setup_firewall
    start_service
    show_completion_message
}

# Run main function
main "$@"
