#!/bin/bash

# Claude Project Proxy Deployment Script

echo "🚀 Deploying Claude Project Proxy Worker..."

# Check if API token is already set
if npx wrangler secret list | grep -q "CLOUDFLARE_API_TOKEN"; then
  echo "✅ API token already configured"
else
  echo "⚠️  Setting up API token..."
  echo "Please enter your Cloudflare API token (it will be stored securely):"
  npx wrangler secret put CLOUDFLARE_API_TOKEN
fi

echo ""
echo "📦 Building and deploying..."
npm run deploy

echo ""
echo "🎉 Deployment complete!"
echo ""
echo "Your Claude Project Proxy is now available at:"
echo "https://claude-project-proxy.YOUR_SUBDOMAIN.workers.dev"
echo ""
echo "📖 Next steps:"
echo "1. Test the /health endpoint"
echo "2. Extract your Claude session cookies (see ../scripts/test-claude-api.md)"
echo "3. Test the /projects endpoint with your cookies"
echo ""
echo "📝 Example usage:"
echo 'curl -X POST "https://claude-project-proxy.YOUR_SUBDOMAIN.workers.dev/projects" \'
echo '  -H "Content-Type: application/json" \'
echo '  -d '"'"'{"cookies": [{"name": "sessionKey", "value": "your-cookie-value", "domain": "claude.ai", "path": "/"}]}'"'"