#!/usr/bin/env node
/**
 * Server Start Helper
 * Used by the CLI tool to start the server
 */

const server = require('./server/server.js');

// Fill data/regions and data/adventures from fates-edge.com in the background
// (missing files only; see server/content-fetch.js). Once per process tree:
// cluster workers re-run this file and must not each fetch.
if (require.main === module && require('cluster').isPrimary) {
    const { fetchContent, contentFetchEnabled } = require('./server/content-fetch.js');
    if (contentFetchEnabled()) {
        fetchContent().catch(e => console.warn('[content] fetch skipped:', e.message));
    }
}

// If run directly, start the server
if (require.main === module) {
    console.log('🚀 Starting Fate\'s Edge Server...');
    console.log(`📡 Version: ${require('./package.json').version}`);
    console.log(`🔧 Environment: ${process.env.NODE_ENV || 'development'}`);
    
    // The server.js will handle the actual startup
    // It will listen on the PORT env var or default to 3000
}

module.exports = server;
