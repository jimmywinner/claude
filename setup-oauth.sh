#!/bin/bash
# OAuth Setup Script for Claude Project Proxy
# Sets up GitHub OAuth App and configures Cloudflare Worker

set -e

echo "🔐 OAuth Setup for Claude Project Proxy"
echo "========================================"
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Worker URL
WORKER_URL="https://claude-project-proxy.authorityandbrand.workers.dev"

echo -e "${YELLOW}Step 1: Create GitHub OAuth App${NC}"
echo "--------------------------------------"
echo "Visit: https://github.com/settings/developers"
echo ""
echo "Click 'New OAuth App' and use these settings:"
echo ""
echo "  Application name: Claude Project Proxy MCP"
echo "  Homepage URL: ${WORKER_URL}"
echo "  Authorization callback URL: ${WORKER_URL}/callback"
echo ""
echo "After creating the app, you'll receive:"
echo "  - Client ID"
echo "  - Client Secret (generate one)"
echo ""
read -p "Press Enter when you have the Client ID and Client Secret ready..."

echo ""
echo -e "${YELLOW}Step 2: Enter OAuth Credentials${NC}"
echo "--------------------------------------"
read -p "GitHub Client ID: " GITHUB_CLIENT_ID
read -sp "GitHub Client Secret: " GITHUB_CLIENT_SECRET
echo ""

echo ""
echo -e "${YELLOW}Step 3: Create KV Namespace for OAuth${NC}"
echo "--------------------------------------"
echo "Creating OAUTH_KV namespace..."
KV_OUTPUT=$(npx wrangler kv:namespace create OAUTH_KV 2>&1)
echo "$KV_OUTPUT"

# Extract KV namespace ID from output
KV_ID=$(echo "$KV_OUTPUT" | grep -o 'id = "[^"]*"' | cut -d'"' -f2)

if [ -z "$KV_ID" ]; then
  echo -e "${RED}Failed to create KV namespace. Please create manually:${NC}"
  echo "  npx wrangler kv:namespace create OAUTH_KV"
  exit 1
fi

echo -e "${GREEN}✓ KV namespace created: $KV_ID${NC}"

echo ""
echo -e "${YELLOW}Step 4: Update wrangler.jsonc${NC}"
echo "--------------------------------------"
# Update wrangler.jsonc with actual KV ID
sed -i.bak "s/PLACEHOLDER_CREATE_WITH_WRANGLER/$KV_ID/g" wrangler.jsonc
echo -e "${GREEN}✓ wrangler.jsonc updated${NC}"

echo ""
echo -e "${YELLOW}Step 5: Set Secrets${NC}"
echo "--------------------------------------"
echo "Setting GitHub OAuth secrets..."

echo "$GITHUB_CLIENT_ID" | npx wrangler secret put GITHUB_CLIENT_ID
echo "$GITHUB_CLIENT_SECRET" | npx wrangler secret put GITHUB_CLIENT_SECRET

# Generate random encryption key
ENCRYPTION_KEY=$(openssl rand -hex 32)
echo "$ENCRYPTION_KEY" | npx wrangler secret put COOKIE_ENCRYPTION_KEY

echo -e "${GREEN}✓ Secrets configured${NC}"

echo ""
echo -e "${YELLOW}Step 6: Deploy Worker${NC}"
echo "--------------------------------------"
read -p "Deploy worker now? (y/n): " DEPLOY

if [ "$DEPLOY" = "y" ] || [ "$DEPLOY" = "Y" ]; then
  echo "Deploying..."
  npm run deploy
  echo -e "${GREEN}✓ Worker deployed${NC}"
fi

echo ""
echo -e "${GREEN}✅ OAuth Setup Complete!${NC}"
echo "========================================"
echo ""
echo "Next steps:"
echo ""
echo "1. Test OAuth flow:"
echo "   Visit: ${WORKER_URL}/authorize"
echo "   You should be redirected to GitHub login"
echo ""
echo "2. Configure claude.ai custom connector:"
echo "   - Navigate to claude.ai → Settings → Integrations"
echo "   - Add Custom Connector"
echo "   - SSE URL: ${WORKER_URL}/sse"
echo "   - OAuth Provider: GitHub"
echo "   - Client ID: $GITHUB_CLIENT_ID"
echo "   - Authorization URL: ${WORKER_URL}/authorize"
echo "   - Token URL: (not used for SSE)"
echo ""
echo "3. Connector Configuration Summary:"
echo "   {"
echo "     \"url\": \"${WORKER_URL}/sse\","
echo "     \"oauth\": {"
echo "       \"provider\": \"github\","
echo "       \"client_id\": \"$GITHUB_CLIENT_ID\","
echo "       \"authorize_url\": \"${WORKER_URL}/authorize\""
echo "     }"
echo "   }"
echo ""
echo "GitHub OAuth App URL:"
echo "https://github.com/settings/applications/$GITHUB_CLIENT_ID"
echo ""
