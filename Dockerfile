# Use official Node.js Alpine image for smallest size
FROM node:18-alpine

# Set metadata
LABEL name="server-monitor" \
      version="1.0.0" \
      description="Ultra-lightweight server monitoring dashboard" \
      maintainer="Server Monitor Team"

# Create app directory and user
RUN addgroup -g 1001 -S monitor && \
    adduser -S -D -H -u 1001 -G monitor monitor

WORKDIR /app

# Copy package files first for better caching
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production && \
    npm cache clean --force

# Copy application files
COPY . .

# Create necessary directories and set permissions
RUN mkdir -p logs && \
    chown -R monitor:monitor /app

# Switch to non-root user
USER monitor

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD node -e "require('http').get('http://localhost:3000/health', (res) => { process.exit(res.statusCode === 200 ? 0 : 1) }).on('error', () => process.exit(1))"

# Start the application
CMD ["node", "server.js"]
