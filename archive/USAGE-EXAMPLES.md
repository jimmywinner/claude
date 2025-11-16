# Claude API Proxy - Practical Usage Examples

**Service URL**: https://claude-project-proxy.authorityandbrand.workers.dev

This document provides practical, copy-paste-ready examples for common use cases.

---

## Table of Contents
1. [Getting Started](#getting-started)
2. [Project Management](#project-management)
3. [Document Management](#document-management)
4. [File Management](#file-management)
5. [Conversation Management](#conversation-management)
6. [Bulk Operations](#bulk-operations)
7. [Advanced Patterns](#advanced-patterns)

---

## Getting Started

### 1. Check Service Health
```javascript
// Basic health check
const response = await fetch('https://claude-project-proxy.authorityandbrand.workers.dev/health');
const health = await response.json();
console.log('Service Status:', health.status);
console.log('Version:', health.version);
console.log('Features:', health.features);
```

### 2. Discover Available Endpoints
```javascript
// Get complete endpoint reference
const response = await fetch('https://claude-project-proxy.authorityandbrand.workers.dev/endpoints');
const endpoints = await response.json();

// List all categories
Object.keys(endpoints.endpoints).forEach(category => {
  console.log(`${category}:`, endpoints.endpoints[category].length, 'endpoints');
});
```

### 3. Your Organization ID
```javascript
// The proxy automatically uses your organization ID
// But you can verify it from the endpoints response
const response = await fetch('https://claude-project-proxy.authorityandbrand.workers.dev/endpoints');
const data = await response.json();
console.log('Your Org ID:', data.orgId);
// Result: f1f8a19a-2cfe-46d4-90ac-7e923275f907
```

---

## Project Management

### List All Projects
```javascript
// Simple version
const response = await fetch('https://claude-project-proxy.authorityandbrand.workers.dev/projects?limit=50');
const projects = await response.json();
console.log(`Found ${projects.length} projects`);

// Full version with all options
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const url = `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects?` +
  new URLSearchParams({
    include_harmony_projects: 'true',
    limit: '50',
    starred: 'false'
  });
const response = await fetch(url);
const projects = await response.json();
```

### Get Starred Projects Only
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const url = `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects?` +
  new URLSearchParams({
    starred: 'true',
    limit: '100'
  });
const response = await fetch(url);
const starredProjects = await response.json();
console.log('Starred projects:', starredProjects.map(p => p.name));
```

### Get Project Count
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects/count`
);
const data = await response.json();
console.log('Total projects:', data.count);
```

### Get Specific Project Details
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const projectId = 'your-project-id-here';

const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects/${projectId}`
);
const project = await response.json();
console.log('Project:', project.name);
console.log('Description:', project.description);
console.log('Created:', project.created_at);
```

### Create a New Project
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const newProject = {
  name: 'API Testing Project',
  description: 'A project created via the API proxy',
  is_private: true
};

const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects`,
  {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(newProject)
  }
);
const created = await response.json();
console.log('Created project:', created.uuid);
```

### Update a Project
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const projectId = 'your-project-id-here';

const updates = {
  name: 'Updated Project Name',
  description: 'Updated description',
  starred: true
};

const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects/${projectId}`,
  {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates)
  }
);
const updated = await response.json();
console.log('Updated project:', updated.name);
```

### Delete a Project
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const projectId = 'your-project-id-here';

const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects/${projectId}`,
  { method: 'DELETE' }
);

if (response.ok) {
  console.log('Project deleted successfully');
} else {
  console.error('Failed to delete project');
}
```

---

## Document Management

### List Documents in a Project
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const projectId = 'your-project-id-here';

const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects/${projectId}/docs`
);
const documents = await response.json();
console.log(`Found ${documents.length} documents`);
documents.forEach(doc => {
  console.log('-', doc.file_name, `(${doc.content.length} characters)`);
});
```

### Create a Text Document
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const projectId = 'your-project-id-here';

const newDoc = {
  file_name: 'project-notes.md',
  content: `# Project Notes

## Overview
This document contains project notes and requirements.

## Next Steps
- Complete phase 1
- Review documentation
- Deploy to production
`
};

const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects/${projectId}/docs`,
  {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(newDoc)
  }
);
const created = await response.json();
console.log('Created document:', created.uuid);
```

### Create Documentation with Code Examples
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const projectId = 'your-project-id-here';

const apiDoc = {
  file_name: 'api-documentation.md',
  content: `# API Documentation

## Authentication
All API requests require authentication via session token.

\`\`\`javascript
const response = await fetch('/api/endpoint', {
  headers: {
    'Cookie': 'sessionKey=your_token_here'
  }
});
\`\`\`

## Endpoints

### GET /projects
Returns a list of all projects.

**Response:**
\`\`\`json
{
  "projects": [
    { "id": "123", "name": "My Project" }
  ]
}
\`\`\`
`
};

const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects/${projectId}/docs`,
  {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(apiDoc)
  }
);
```

### Update a Document
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const projectId = 'your-project-id-here';
const docId = 'your-doc-id-here';

const updates = {
  content: `# Updated Content

This document has been updated with new information.

## Recent Changes
- Added new section
- Updated examples
- Corrected errors
`
};

const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects/${projectId}/docs/${docId}`,
  {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates)
  }
);
const updated = await response.json();
```

### Get Specific Document
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const projectId = 'your-project-id-here';
const docId = 'your-doc-id-here';

const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects/${projectId}/docs/${docId}`
);
const doc = await response.json();
console.log('Document:', doc.file_name);
console.log('Content:', doc.content);
```

### Delete a Document
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const projectId = 'your-project-id-here';
const docId = 'your-doc-id-here';

const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects/${projectId}/docs/${docId}`,
  { method: 'DELETE' }
);

if (response.ok) {
  console.log('Document deleted');
}
```

---

## File Management

### List Files in a Project
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const projectId = 'your-project-id-here';

const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects/${projectId}/files`
);
const files = await response.json();
console.log(`Found ${files.length} files`);
files.forEach(file => {
  console.log('-', file.file_name, `(${file.file_size} bytes)`);
});
```

### Upload a File (Browser)
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const projectId = 'your-project-id-here';

// From file input
const fileInput = document.getElementById('file-input');
const file = fileInput.files[0];

const formData = new FormData();
formData.append('file', file);

const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects/${projectId}/files`,
  {
    method: 'POST',
    body: formData
  }
);
const uploaded = await response.json();
console.log('Uploaded file:', uploaded.uuid);
```

### Upload a File (Node.js)
```javascript
const fs = require('fs');
const FormData = require('form-data');

const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const projectId = 'your-project-id-here';

const formData = new FormData();
formData.append('file', fs.createReadStream('./document.pdf'));

const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects/${projectId}/files`,
  {
    method: 'POST',
    body: formData
  }
);
const uploaded = await response.json();
```

### Delete a File
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const projectId = 'your-project-id-here';
const fileId = 'your-file-id-here';

const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects/${projectId}/files/${fileId}`,
  { method: 'DELETE' }
);

if (response.ok) {
  console.log('File deleted');
}
```

---

## Conversation Management

### List All Conversations
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';

const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/chat_conversations?limit=50`
);
const conversations = await response.json();
console.log(`Found ${conversations.length} conversations`);
```

### Get Conversation Count
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';

const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/chat_conversations/count`
);
const data = await response.json();
console.log('Total conversations:', data.count);
```

### Get Project Conversations (Convenience Endpoint)
```javascript
const projectId = 'your-project-id-here';

const response = await fetch(
  `https://claude-project-proxy.authorityandbrand.workers.dev/conversations/${projectId}?limit=50`
);
const conversations = await response.json();
```

---

## Bulk Operations

### Fetch Multiple Resources in Parallel
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';

const bulkRequest = {
  operations: [
    { id: 'project-count', method: 'GET', endpoint: `/organizations/${orgId}/projects/count` },
    { id: 'projects', method: 'GET', endpoint: `/organizations/${orgId}/projects?limit=10` },
    { id: 'conversations', method: 'GET', endpoint: `/organizations/${orgId}/chat_conversations/count` },
    { id: 'health', method: 'GET', endpoint: '/health' }
  ],
  options: {
    parallel: true,
    maxConcurrency: 5
  }
};

const response = await fetch('https://claude-project-proxy.authorityandbrand.workers.dev/bulk', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(bulkRequest)
});
const results = await response.json();

// Process results
console.log('Summary:', results.summary);
results.results.forEach(result => {
  console.log(`${result.id}:`, result.success ? '✅ Success' : '❌ Failed');
  if (result.success) {
    console.log('  Data:', result.data);
  }
});
```

### Create Multiple Documents at Once
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const projectId = 'your-project-id-here';

const documents = [
  { file_name: 'readme.md', content: '# README\n\nProject documentation.' },
  { file_name: 'notes.md', content: '# Notes\n\nDevelopment notes.' },
  { file_name: 'todo.md', content: '# TODO\n\n- [ ] Task 1\n- [ ] Task 2' }
];

const bulkRequest = {
  operations: documents.map((doc, index) => ({
    id: `doc-${index}`,
    method: 'POST',
    endpoint: `/organizations/${orgId}/projects/${projectId}/docs`,
    body: doc
  })),
  options: { parallel: true }
};

const response = await fetch('https://claude-project-proxy.authorityandbrand.workers.dev/bulk', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(bulkRequest)
});
const results = await response.json();
console.log(`Created ${results.summary.successful} documents`);
```

### Update Multiple Projects
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const projectUpdates = [
  { id: 'project-1-id', updates: { starred: true } },
  { id: 'project-2-id', updates: { starred: true } },
  { id: 'project-3-id', updates: { starred: false } }
];

const bulkRequest = {
  operations: projectUpdates.map(({ id, updates }, index) => ({
    id: `update-${index}`,
    method: 'PATCH',
    endpoint: `/organizations/${orgId}/projects/${id}`,
    body: updates
  })),
  options: { parallel: true, maxConcurrency: 3 }
};

const response = await fetch('https://claude-project-proxy.authorityandbrand.workers.dev/bulk', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(bulkRequest)
});
const results = await response.json();
console.log('Updated projects:', results.summary.successful);
```

---

## Advanced Patterns

### Pattern 1: Dashboard Data Aggregation
```javascript
// Fetch all dashboard data in one request
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';

const bulkRequest = {
  operations: [
    { id: 'project-count', method: 'GET', endpoint: `/organizations/${orgId}/projects/count` },
    { id: 'conversation-count', method: 'GET', endpoint: `/organizations/${orgId}/chat_conversations/count` },
    { id: 'starred-projects', method: 'GET', endpoint: `/organizations/${orgId}/projects?starred=true&limit=5` },
    { id: 'recent-projects', method: 'GET', endpoint: `/organizations/${orgId}/projects?limit=5` },
    { id: 'health', method: 'GET', endpoint: '/health' }
  ],
  options: { parallel: true }
};

const response = await fetch('https://claude-project-proxy.authorityandbrand.workers.dev/bulk', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(bulkRequest)
});
const results = await response.json();

// Build dashboard
const dashboard = {
  projectCount: results.results.find(r => r.id === 'project-count').data.count,
  conversationCount: results.results.find(r => r.id === 'conversation-count').data.count,
  starredProjects: results.results.find(r => r.id === 'starred-projects').data,
  recentProjects: results.results.find(r => r.id === 'recent-projects').data,
  health: results.results.find(r => r.id === 'health').data
};

console.log('Dashboard:', dashboard);
```

### Pattern 2: Project Backup
```javascript
// Backup all project data
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const projectId = 'your-project-id-here';

async function backupProject(orgId, projectId) {
  // Fetch all project data
  const bulkRequest = {
    operations: [
      { id: 'project', method: 'GET', endpoint: `/organizations/${orgId}/projects/${projectId}` },
      { id: 'docs', method: 'GET', endpoint: `/organizations/${orgId}/projects/${projectId}/docs` },
      { id: 'files', method: 'GET', endpoint: `/organizations/${orgId}/projects/${projectId}/files` },
      { id: 'kb-stats', method: 'GET', endpoint: `/organizations/${orgId}/projects/${projectId}/kb/stats` }
    ],
    options: { parallel: true }
  };

  const response = await fetch('https://claude-project-proxy.authorityandbrand.workers.dev/bulk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bulkRequest)
  });
  const results = await response.json();

  // Build backup object
  const backup = {
    timestamp: new Date().toISOString(),
    project: results.results.find(r => r.id === 'project').data,
    documents: results.results.find(r => r.id === 'docs').data,
    files: results.results.find(r => r.id === 'files').data,
    kbStats: results.results.find(r => r.id === 'kb-stats').data
  };

  // Save to file or storage
  console.log('Backup created:', backup);
  return backup;
}

const backup = await backupProject(orgId, projectId);
```

### Pattern 3: Automated Project Setup
```javascript
// Create a new project with initial documentation
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';

async function setupNewProject(name, description) {
  // Step 1: Create project
  const projectResponse = await fetch(
    `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, description, is_private: true })
    }
  );
  const project = await projectResponse.json();
  const projectId = project.uuid;

  // Step 2: Create initial documentation
  const docs = [
    { file_name: 'README.md', content: `# ${name}\n\n${description}` },
    { file_name: 'TODO.md', content: '# TODO\n\n- [ ] Set up project structure\n- [ ] Add documentation' },
    { file_name: 'NOTES.md', content: '# Development Notes\n\n## Getting Started\n\nAdd your notes here.' }
  ];

  const bulkRequest = {
    operations: docs.map((doc, index) => ({
      id: `doc-${index}`,
      method: 'POST',
      endpoint: `/organizations/${orgId}/projects/${projectId}/docs`,
      body: doc
    })),
    options: { parallel: true }
  };

  const docsResponse = await fetch('https://claude-project-proxy.authorityandbrand.workers.dev/bulk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bulkRequest)
  });
  const docsResults = await docsResponse.json();

  console.log('Project setup complete:');
  console.log('  Project ID:', projectId);
  console.log('  Documents created:', docsResults.summary.successful);

  return { project, documents: docsResults.results };
}

const result = await setupNewProject('My New Project', 'A project for testing automation');
```

### Pattern 4: Search Across Multiple Projects
```javascript
// Search for a term across all projects
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const searchTerm = 'API documentation';

async function searchAcrossProjects(searchTerm) {
  // Get all projects
  const projectsResponse = await fetch(
    `https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects?limit=100`
  );
  const projects = await projectsResponse.json();

  // Fetch documents for each project
  const bulkRequest = {
    operations: projects.slice(0, 10).map((project, index) => ({
      id: `docs-${index}`,
      method: 'GET',
      endpoint: `/organizations/${orgId}/projects/${project.uuid}/docs`
    })),
    options: { parallel: true, maxConcurrency: 5 }
  };

  const docsResponse = await fetch('https://claude-project-proxy.authorityandbrand.workers.dev/bulk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bulkRequest)
  });
  const docsResults = await docsResponse.json();

  // Search through documents
  const matches = [];
  docsResults.results.forEach((result, index) => {
    if (result.success && result.data) {
      result.data.forEach(doc => {
        if (doc.content.toLowerCase().includes(searchTerm.toLowerCase())) {
          matches.push({
            project: projects[index].name,
            document: doc.file_name,
            excerpt: doc.content.substring(0, 200)
          });
        }
      });
    }
  });

  return matches;
}

const matches = await searchAcrossProjects('API documentation');
console.log('Search results:', matches);
```

### Pattern 5: Project Synchronization
```javascript
// Keep a local copy in sync with Claude projects
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';

class ProjectSync {
  constructor(orgId) {
    this.orgId = orgId;
    this.baseUrl = 'https://claude-project-proxy.authorityandbrand.workers.dev';
    this.localCache = new Map();
  }

  async sync(projectId) {
    // Fetch latest data
    const bulkRequest = {
      operations: [
        { id: 'project', method: 'GET', endpoint: `/organizations/${this.orgId}/projects/${projectId}` },
        { id: 'docs', method: 'GET', endpoint: `/organizations/${this.orgId}/projects/${projectId}/docs` },
        { id: 'files', method: 'GET', endpoint: `/organizations/${this.orgId}/projects/${projectId}/files` }
      ],
      options: { parallel: true }
    };

    const response = await fetch(`${this.baseUrl}/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bulkRequest)
    });
    const results = await response.json();

    // Update local cache
    const projectData = {
      project: results.results.find(r => r.id === 'project').data,
      documents: results.results.find(r => r.id === 'docs').data,
      files: results.results.find(r => r.id === 'files').data,
      lastSync: new Date().toISOString()
    };

    this.localCache.set(projectId, projectData);
    return projectData;
  }

  getLocal(projectId) {
    return this.localCache.get(projectId);
  }

  async syncAll() {
    // Get all projects
    const response = await fetch(`${this.baseUrl}/api/organizations/${this.orgId}/projects?limit=100`);
    const projects = await response.json();

    // Sync each project
    const results = [];
    for (const project of projects) {
      const data = await this.sync(project.uuid);
      results.push(data);
    }

    return results;
  }
}

const sync = new ProjectSync(orgId);
await sync.syncAll();
console.log('All projects synced');
```

---

## Error Handling

### Comprehensive Error Handling
```javascript
async function safeApiCall(url, options = {}) {
  try {
    const response = await fetch(url, options);

    // Handle rate limiting
    if (response.status === 429) {
      const resetTime = parseInt(response.headers.get('X-RateLimit-Reset'));
      const waitTime = resetTime - Date.now();
      console.warn(`Rate limited. Retry after ${waitTime}ms`);
      throw new Error(`Rate limit exceeded. Retry after ${waitTime}ms`);
    }

    // Handle server errors
    if (response.status >= 500) {
      const error = await response.json();
      console.error('Server error:', error);
      throw new Error(`Server error: ${error.message}`);
    }

    // Handle client errors
    if (response.status >= 400) {
      const error = await response.json();
      console.error('Client error:', error);
      throw new Error(`Client error: ${error.error || error.message}`);
    }

    // Success
    return await response.json();

  } catch (error) {
    console.error('API call failed:', error);
    throw error;
  }
}

// Usage
try {
  const data = await safeApiCall('https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations');
  console.log('Data:', data);
} catch (error) {
  console.error('Failed:', error.message);
}
```

---

## Monitoring and Performance

### Track Request Performance
```javascript
async function monitoredRequest(url, options = {}) {
  const startTime = Date.now();

  const response = await fetch(url, options);
  const data = await response.json();

  const metrics = {
    url,
    method: options.method || 'GET',
    status: response.status,
    duration: Date.now() - startTime,
    requestId: response.headers.get('X-Request-ID'),
    responseTime: response.headers.get('X-Response-Time'),
    cacheStatus: response.headers.get('X-Cache'),
    timestamp: new Date().toISOString()
  };

  console.log('Request Metrics:', metrics);
  return { data, metrics };
}

// Usage
const { data, metrics } = await monitoredRequest(
  'https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations'
);
```

---

## Summary

This guide provides practical examples for all common use cases with the Claude API Proxy. All examples are copy-paste ready and use the actual deployed service URL.

**Key Points**:
- Replace `your-project-id-here`, `your-doc-id-here`, etc. with actual IDs
- The organization ID is: `f1f8a19a-2cfe-46d4-90ac-7e923275f907`
- All endpoints support standard HTTP methods (GET, POST, PATCH, DELETE)
- Use bulk operations for better performance when fetching multiple resources
- Monitor request performance using custom headers
- Implement proper error handling for production use

**Next Steps**:
1. Try the examples with your own project IDs
2. Explore the bulk operations for complex workflows
3. Implement the advanced patterns for your use case
4. Review the TEST-REPORT.md for more details on features

Happy coding!
