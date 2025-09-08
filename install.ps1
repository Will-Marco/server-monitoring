# Server Monitor Installation Script for Windows
# Run as Administrator for system-wide installation

param(
    [int]$Port = 3000,
    [string]$InstallDir = "C:\ServerMonitor",
    [string]$ServiceName = "ServerMonitor",
    [switch]$Help
)

# Show help
if ($Help) {
    Write-Host "Server Monitor Installation Script for Windows" -ForegroundColor Green
    Write-Host "=============================================="
    Write-Host ""
    Write-Host "Usage: .\install.ps1 [OPTIONS]"
    Write-Host ""
    Write-Host "Options:"
    Write-Host "  -Port PORT         Set service port (default: 3000)"
    Write-Host "  -InstallDir DIR    Set installation directory (default: C:\ServerMonitor)"
    Write-Host "  -ServiceName NAME  Set service name (default: ServerMonitor)"
    Write-Host "  -Help             Show this help message"
    Write-Host ""
    Write-Host "Examples:"
    Write-Host "  .\install.ps1                           # Install with defaults"
    Write-Host "  .\install.ps1 -Port 8080               # Install on port 8080"
    Write-Host "  .\install.ps1 -InstallDir D:\Monitor   # Install to D:\Monitor"
    exit 0
}

# Helper functions
function Write-Info {
    param([string]$Message)
    Write-Host "[INFO] $Message" -ForegroundColor Blue
}

function Write-Success {
    param([string]$Message)
    Write-Host "[SUCCESS] $Message" -ForegroundColor Green
}

function Write-Warning {
    param([string]$Message)
    Write-Host "[WARNING] $Message" -ForegroundColor Yellow
}

function Write-Error {
    param([string]$Message)
    Write-Host "[ERROR] $Message" -ForegroundColor Red
}

function Test-Administrator {
    $currentPrincipal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
    return $currentPrincipal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Test-NodeJS {
    Write-Info "Checking Node.js installation..."
    
    try {
        $nodeVersion = node --version
        $versionNumber = [int]($nodeVersion.Substring(1).Split('.')[0])
        
        if ($versionNumber -lt 14) {
            Write-Error "Node.js version 14 or higher is required. Current version: $nodeVersion"
            Write-Info "Please download from: https://nodejs.org/"
            exit 1
        }
        
        Write-Success "Node.js $nodeVersion found"
        return $true
    }
    catch {
        Write-Error "Node.js is not installed or not in PATH"
        Write-Info "Please download from: https://nodejs.org/"
        exit 1
    }
}

function Test-NPM {
    Write-Info "Checking npm installation..."
    
    try {
        $npmVersion = npm --version
        Write-Success "npm $npmVersion found"
        return $true
    }
    catch {
        Write-Error "npm is not installed or not in PATH"
        exit 1
    }
}

function Install-Application {
    Write-Info "Installing Server Monitor to $InstallDir..."
    
    # Create installation directory
    if (!(Test-Path $InstallDir)) {
        New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
    }
    
    # Copy files
    $sourceDir = Get-Location
    Copy-Item -Path "$sourceDir\*" -Destination $InstallDir -Recurse -Force -Exclude @('.git', 'node_modules', '.gitignore')
    
    # Install dependencies
    Write-Info "Installing dependencies..."
    Set-Location $InstallDir
    npm install --production
    
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Failed to install dependencies"
        exit 1
    }
    
    Write-Success "Application installed successfully!"
}

function Install-WindowsService {
    Write-Info "Installing Windows Service..."
    
    # Check if node-windows is available
    try {
        npm list node-windows -g | Out-Null
    }
    catch {
        Write-Info "Installing node-windows globally..."
        npm install -g node-windows
    }
    
    # Create service installation script
    $serviceScript = @"
var Service = require('node-windows').Service;

// Create a new service object
var svc = new Service({
    name: '$ServiceName',
    description: 'Server Monitor - Real-time system monitoring dashboard',
    script: '$InstallDir\\server.js',
    nodeOptions: [
        '--harmony',
        '--max_old_space_size=4096'
    ],
    env: {
        name: 'NODE_ENV',
        value: 'production'
    }
});

// Listen for the "install" event, which indicates the process is available as a service.
svc.on('install', function(){
    console.log('Service installed successfully!');
    svc.start();
});

svc.on('start', function(){
    console.log('Service started successfully!');
});

// Install the service
svc.install();
"@
    
    $serviceScript | Out-File -FilePath "$InstallDir\install-service.js" -Encoding utf8
    
    # Run service installation
    Set-Location $InstallDir
    node install-service.js
    
    Write-Success "Windows Service installed!"
}

function Set-FirewallRule {
    Write-Info "Configuring Windows Firewall..."
    
    try {
        # Check if rule already exists
        $existingRule = Get-NetFirewallRule -DisplayName "Server Monitor" -ErrorAction SilentlyContinue
        
        if ($existingRule) {
            Write-Info "Firewall rule already exists"
        } else {
            # Create new firewall rule
            New-NetFirewallRule -DisplayName "Server Monitor" -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow | Out-Null
            Write-Success "Firewall rule created for port $Port"
        }
    }
    catch {
        Write-Warning "Failed to configure firewall. You may need to manually allow port $Port"
        Write-Info "Manually create rule: Windows Firewall -> Advanced Settings -> Inbound Rules -> New Rule"
    }
}

function Test-Service {
    Write-Info "Checking service status..."
    
    Start-Sleep -Seconds 5
    
    try {
        $service = Get-Service -Name $ServiceName -ErrorAction Stop
        if ($service.Status -eq "Running") {
            Write-Success "Service is running!"
            return $true
        } else {
            Write-Warning "Service is not running. Status: $($service.Status)"
            return $false
        }
    }
    catch {
        Write-Error "Service not found or failed to start"
        return $false
    }
}

function Show-CompletionMessage {
    Write-Success "🚀 Server Monitor installation completed!"
    Write-Host ""
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Green
    Write-Host "✅ Installation Summary:" -ForegroundColor Green
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Green
    Write-Host "📍 Installation Directory: " -NoNewline -ForegroundColor White
    Write-Host "$InstallDir" -ForegroundColor Cyan
    Write-Host "🌐 Dashboard URL: " -NoNewline -ForegroundColor White
    Write-Host "http://localhost:$Port" -ForegroundColor Cyan
    Write-Host "🔧 Service Name: " -NoNewline -ForegroundColor White
    Write-Host "$ServiceName" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "🔧 Service Management:" -ForegroundColor Green
    Write-Host "  Start:   " -NoNewline -ForegroundColor White
    Write-Host "Start-Service -Name $ServiceName" -ForegroundColor Yellow
    Write-Host "  Stop:    " -NoNewline -ForegroundColor White
    Write-Host "Stop-Service -Name $ServiceName" -ForegroundColor Yellow
    Write-Host "  Restart: " -NoNewline -ForegroundColor White
    Write-Host "Restart-Service -Name $ServiceName" -ForegroundColor Yellow
    Write-Host "  Status:  " -NoNewline -ForegroundColor White
    Write-Host "Get-Service -Name $ServiceName" -ForegroundColor Yellow
    Write-Host "  Logs:    " -NoNewline -ForegroundColor White
    Write-Host "Get-EventLog -LogName Application -Source $ServiceName" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "📊 Service Management GUI:" -ForegroundColor Green
    Write-Host "  Open services.msc and look for '$ServiceName'" -ForegroundColor White
    Write-Host ""
    Write-Host "📖 Configuration:" -ForegroundColor Green
    Write-Host "  Edit: " -NoNewline -ForegroundColor White
    Write-Host "$InstallDir\server.js" -ForegroundColor Yellow
    Write-Host "  Port: Set environment variable PORT=$Port" -ForegroundColor White
    Write-Host ""
    Write-Host "🌐 Access your dashboard at: " -NoNewline -ForegroundColor Green
    Write-Host "http://localhost:$Port" -ForegroundColor Cyan
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Green
}

function Uninstall-Service {
    Write-Info "To uninstall the service later, run:"
    Write-Host "  1. Stop-Service -Name $ServiceName" -ForegroundColor Yellow
    Write-Host "  2. sc.exe delete $ServiceName" -ForegroundColor Yellow
    Write-Host "  3. Remove-Item -Path '$InstallDir' -Recurse -Force" -ForegroundColor Yellow
}

# Main installation process
function Main {
    Write-Host ""
    Write-Host "🚀 Server Monitor Installation Script for Windows" -ForegroundColor Green
    Write-Host "=================================================" -ForegroundColor Green
    Write-Host ""
    
    # Check if running as administrator
    if (!(Test-Administrator)) {
        Write-Warning "This script is not running as Administrator."
        Write-Warning "Some features may not work properly."
        Write-Host "Press Enter to continue or Ctrl+C to exit and run as Administrator..."
        Read-Host
    }
    
    # Check requirements
    Test-NodeJS
    Test-NPM
    
    # Install application
    Install-Application
    
    # Install as Windows Service
    try {
        Install-WindowsService
        Set-FirewallRule
        
        if (Test-Service) {
            Show-CompletionMessage
        } else {
            Write-Warning "Service installation completed but service is not running."
            Write-Info "Try starting manually: Start-Service -Name $ServiceName"
        }
    }
    catch {
        Write-Error "Failed to install Windows Service: $_"
        Write-Info "You can still run the application manually:"
        Write-Info "  cd $InstallDir"
        Write-Info "  node server.js"
    }
    
    Write-Host ""
    Uninstall-Service
}

# Error handling
$ErrorActionPreference = "Stop"

try {
    Main
}
catch {
    Write-Error "Installation failed: $_"
    Write-Info "Check the error messages above and try again."
    exit 1
}
