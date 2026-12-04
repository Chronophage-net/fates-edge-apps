/**
 * Who is at the table: the client list, the GM, and finding someone by
 * id or name.
 */
const S = require('./state');
const { updateSidebar } = require('./screen');

function updateClients(clientsArray) {
    S.clients = {};
    clientsArray.forEach(c => {
        S.clients[c.id] = c;
        if (c.role === 'gm') S.gmId = c.id;
    });
    if (!clientsArray.some(c => c.role === 'gm')) S.gmId = null;
    if (S.myClientId && S.clients[S.myClientId]) S.myRole = S.clients[S.myClientId].role || S.myRole;
    updateSidebar();
}

function updateGmFromClients() {
    for (let id in S.clients) {
        if (S.clients[id].role === 'gm') { S.gmId = id; return; }
    }
    S.gmId = null;
}

function getCurrentGM() { return S.gmId ? S.clients[S.gmId] : null; }

function findClient(idOrName) {
    if (S.clients[idOrName]) return S.clients[idOrName];
    const lower = idOrName.toLowerCase();
    for (let id in S.clients) {
        if (S.clients[id].name && S.clients[id].name.toLowerCase() === lower) return S.clients[id];
    }
    return null;
}

module.exports = { findClient, getCurrentGM, updateClients, updateGmFromClients };
