# Roles & Permissions

> Implemented in `server/room.js` (`handleGmRequest`/`handleGmApproval`/`handleRoleChangeRequest`) and `server/security.js` (`isGmLike`/`canManageGmSeat`/`isSpectator`). Promoted out of `DESIGN.md` into its own document since this is the most load-bearing part of the server's design and was previously buried at the bottom of a much longer file.

---

## 1. The five roles

Every connected client has exactly one role at a time, held on `client.role` (in-memory, per connection) and mirrored to `room_memberships.role` (persistent, per account) once the client is authenticated.

```mermaid
flowchart TD
    GM["👑 gm\n(exactly one per room)"]
    COGM["🛡️ co-gm\n(0 or more, uncapped)"]
    ASSIST["🤝 assistant-gm\n(0 or more, uncapped -- typically\nthe AI GM Bot's own client)"]
    PLAYER["🎭 player\n(default role)"]
    SPEC["👁️ spectator\n(read-only)"]

    GM -- "grants / revokes" --> COGM
    GM -- "grants / revokes" --> ASSIST
    GM -- "role_change_request" --> PLAYER
    GM -- "role_change_request" --> SPEC
    COGM -. "cannot promote/demote anyone" .-> PLAYER

    classDef gm fill:#d4af37,stroke:#7a5c00,color:#1a1400,font-weight:bold;
    classDef cogm fill:#8a6fd6,stroke:#4a2f9e,color:#fff;
    classDef assist fill:#2f9e6f,stroke:#155c3f,color:#fff;
    classDef player fill:#3a6fb0,stroke:#1a3a66,color:#fff;
    classDef spec fill:#555,stroke:#222,color:#fff;
    class GM gm;
    class COGM cogm;
    class ASSIST assist;
    class PLAYER player;
    class SPEC spec;
```

Only the GM seat itself is capped at exactly one; the diagram's downward arrows are permission *grants*, not a strict reporting hierarchy — a Co-GM's permissions are a subset of the GM's, not a link in an approval chain. `assistant-gm` (v4.12) is a sibling of Co-GM in the granting mechanism (same GM-only `role_change_request` flow, same session-vs-persisted choice) but carries only the narrow story-authority permissions in the matrix below. It exists as a recognizable seat the AI GM Bot's own client can hold; see `fates-edge-ai-gm-bot`'s README "Assistant GM Mode" for what the bot does once it's assigned.

## 2. Permission matrix

| Action | GM | Co-GM | Assistant GM | Player | Spectator |
|---|:---:|:---:|:---:|:---:|:---:|
| Draw/shuffle the deck or Crown Spread | ✅ | ✅ | ✅ | ❌ | ❌ |
| Read deck history | ✅ | ✅ | ✅ | ✅ | ✅ |
| Edit any character | ✅ | ✅ | ❌ | Own claimed character only | ❌ |
| Set the table's scene timers (`state-updated` with `timers`) | ✅ | ✅ | ❌ | ❌ | ❌ |
| End the scene for everyone (`scene-ended`) | ✅ | ✅ | ✅ | ❌ | ❌ |
| Kick / ban / unban a client | ✅ | ✅ | ❌ | ❌ | ❌ |
| Set/clear room password | ✅ | ✅ | ❌ | ❌ | ❌ |
| GM-only / secret adventure state | ✅ | ✅ | ❌ | ❌ | ❌ |
| Promote/demote a Co-GM or Assistant GM | ✅ | ❌ | ❌ | ❌ | ❌ |
| Transfer/revoke the GM seat | ✅ | ❌ | ❌ | ❌ | ❌ |
| Delete / reset the room | ✅ | ❌ | ❌ | ❌ | ❌ |
| View public room/adventure state | ✅ | ✅ | ✅ | ✅ | ✅ |
| Claim / release a character | n/a (doesn't need one) | n/a | n/a | ✅ | ❌ |
| Chat, roll, signal voice, or update presence | ✅ | ✅ | ✅ | ✅ | ❌ |
| Draw/update the whiteboard or send generic game events | ✅ | ✅ | ✅ | ✅ | ❌ |

`state-updated` is open to players and GMs alike, but what it may change is decided per character in `server/state-sync.js`. A GM or Co-GM may replace the roster; characters a player has claimed or is sharing stay, with their owner. A Player may update only the character they have claimed. Anything else is refused with `CHARACTER_EDIT_DENIED`. The room's roster with the accepted changes, and the GM's scene timers, are relayed to the room. The raw message never is, so a client's local state (notes, campaign, GM data) cannot reach other clients this way. Campaign and shelved timers are dropped before they are stored or relayed, and late joiners receive the table's timers with `room-joined`/`room-state`.

The three seat-management rows (promote/demote Co-GM/Assistant GM, transfer GM, delete/reset room) are gated by a strict `role === 'gm'` check (`security.canManageGmSeat()`) — everything else a GM can do, a Co-GM can also do, via `security.isGmLike(role)`. `assistant-gm` is deliberately **not** in `isGmLike()`'s set. It receives only the explicit story-authority event set used for narration (including deck draws, TTS, and assistant suggestions); character edits, roster control, secrets, and changes to the shared adventure record remain unavailable.

Spectator read-only status is enforced before dispatch on both transports. A spectator may join or
leave and request public snapshots: clients, synchronized public state, deck history, public
adventure state, ad-hoc timers, and installed-module metadata. Everything else is denied by
default, including unknown events added in a future release. That means no chat, rolls, character
selection, presence edits, whiteboard changes, voice/TURN participation, generic event relay, GM
requests, or GM reference data. A saved spectator assignment is also restored on reconnect instead
of trusting a newly self-declared player role. On plain WebSocket connections, room events are
held until the asynchronous account/membership handshake finishes, closing the brief interval in
which a returning spectator previously still carried the transport's temporary `player` default.
Socket.IO also remembers session-only roles per room for the life of a connection, so leaving and
rejoining the same room cannot wash off a Spectator assignment. The account-authenticated REST
claim/release routes apply the same restriction, so changing transports does not provide a write
path into the live roster. A spectator may still edit their private account character library;
that does not change any room.

## 3. How a role actually changes

```mermaid
sequenceDiagram
    participant GM as GM client
    participant Server as room.js
    participant Storage as storage.js (DB)
    participant Room as Everyone in the room

    GM->>Server: role_change_request { targetId, role, persist }
    Server->>Server: security.canManageGmSeat(sender) ?
    alt sender is not strictly 'gm'
        Server-->>GM: rejected (Co-GM cannot promote/demote)
    else authorized
        Server->>Server: client.role = role (this connection only)
        opt persist === true (or any demotion)
            Server->>Storage: write room_memberships.role
        end
        Server->>Room: broadcast role_update { targetId, role, byId, persist }
    end
```

Notes:
- `persist: false` (the default) only flips the live connection's role — it reverts to whatever's on file the next time that user joins. Good for "run tonight's fight scene" without a permanent grant.
- `persist: true` writes through to `room_memberships.role`, so the grant survives reconnects.
- **Demotions always persist**, regardless of how the promotion was made — a saved Co-GM can be fully revoked, not just silenced for one session.
- A client's self-declared role on join is only provisionally trusted for `gm`/`player`/`spectator` — **neither `co-gm` nor `assistant-gm` is ever accepted from the client itself.** Each is only restored automatically when the account's persisted `room_memberships.role` already says the same value (i.e. a previously *saved* grant), so nobody can claim Co-GM or Assistant GM by simply asking for it at join time — including a client just claiming to be the AI GM Bot. A persisted `spectator` restriction also overrides the join payload, so reconnecting as `player` does not lift it.
- **Role can only ever change through the flow diagrammed above (or its REST equivalent).** The plain-WebSocket transport's `presence` handler (`server/ws-handlers.js`) used to also accept a `role` field on any presence update and write it straight to `client.role` with no check at all — a connected client could send `{ type: 'presence', role: 'gm' }` and grant itself the GM seat, completely bypassing `canManageGmSeat()`/the one-GM-per-room rule. Fixed in [4.24.1]: presence updates can change a client's display `name`/`activeView` but never its `role` on either transport.

**The GM seat survives a dropped connection** (`server/gm-seat.js`). Whoever becomes GM (joining as GM, `request_gm`, or a handoff) is sent a private seat token (`gmSeatToken` in `room-joined`/`handshake_ack`, `seatToken` in `gm_role_update`); it never appears in presence or any broadcast. When the GM's connection drops, the seat is held for them for `GM_SEAT_HOLD_MS` (default 60 s): `request_gm` and GM joins by anyone else are refused, as Player, with the time left. Rejoining with the token gets the seat back, and if the server hasn't yet noticed the old connection die, that stale connection is dropped instead of the returning GM being refused as a second GM. A handoff, a kick, or the GM leaving the room on purpose ends the hold. The AI GM bot's seat (verified with the server's API key) isn't held back. Before this, a player who took GM came back a Player after any disconnect: the web client rejoined with the role it first joined as (Socket.IO) or none at all (plain WebSocket).

**v4.12: a REST equivalent exists too.** `POST /api/rooms/:code/clients/:clientId/role { role, persist? }` (API-key admin, see `server/api.js`) calls `room.setClientRole()` — the same mutate/persist/broadcast core as the diagram above (`_applyRoleChange()` in `room.js`), just entered from a route instead of a live GM connection. It exists because the socket path requires the *caller* to already be connected to the room holding the GM seat, which every REST-only integration (the Discord bot's admin commands are otherwise entirely `apiRequest()`-based) can't do. There is deliberately **no `canManageGmSeat()` check** on this path — the API key itself is the authorization, exactly like the neighboring kick/ban routes never check a sender's role either. `byId` in the resulting `role_update` broadcast is the literal string `'api'` rather than a client id, so recipients can tell a change came from outside the room.

## 4. Character claim/release

Bridges a player's account-owned character *library* (`GET/POST/PUT/DELETE /api/account/characters`, capped at `storage.MAX_CHARACTERS_PER_USER`) to a room's live character roster (`room.characters`), via a `room_character_claims` table: one row per `(room_code, user_id)`, enforcing exactly one live claim per player per room.

```mermaid
flowchart LR
    Lib["Account character library\n(GET/POST/PUT/DELETE\n/api/account/characters)"]
    Claim["POST /api/rooms/:code/claim-character\n(or socket 'claim-character')"]
    Roster["Room's live roster\n(room.characters)"]
    Release["DELETE .../claim-character\n(or socket 'release-character')"]

    Lib -- "characterId" --> Claim
    Claim -- "binds, sets ownerId" --> Roster
    Roster -- "release-character" --> Release
    Release -. "character stays in library" .-> Lib
```

- Claiming again replaces the previous claim (one live claim per player per room).
- On join/rejoin (either transport), a previously-saved claim auto-resolves against the room's live roster — a returning player doesn't have to re-pick their character every session.
- The claimed character's roster record gets an `ownerId` field. A Player may only write to a character where `room.characterClaims[userId] === normalizeCharKey(name)` (checked via `room.canEditCharacter()`); GM/Co-GM bypass this check entirely; a Spectator never passes it.

### Sharing sheets at the table (`character-share`)

Players without accounts share their sheets over the socket they are seated on (`room.shareCharacters()`; the web client's footer shows the outcome). This replaced the client POSTing to `/api/rooms/:code/characters/update`, which needs the server's admin API key; that route remains for the AI GM bot and admin tools.

- A player sends who they are playing (not their whole roster), plus a random per-browser `shareKey`. The server keeps only its hash, in `room.characterShareOwners`, never on the broadcast character record.
- A player may overwrite only characters they shared first (same key, or same account). GM/Co-GM may overwrite anything. Account-claimed characters and characters the GM put on the roster are refused. Spectators are refused.
- A character a player stops sending is released for anyone to take. Ownership is dropped when a character leaves the roster (`setCharacters`, duplicate cleanup).
- Fields are limited to the sheet (attributes, skills, tracks, avatar, patron) and clamped; `playerName` is the seat's name. The answer is `{ ok, shared: [names], refused: { name: reason } }`, and other clients and the AI GM bot get the usual `state-updated` broadcast.
- When the GM or AI GM changes a shared character's tracks, the player's client takes them onto its sheet (`tableChanges()` in the web client's `core/share-status.js`), so the next share doesn't undo them.

## 5. Where this is enforced in code

| Concern | File | Function(s) |
|---|---|---|
| Role storage & broadcast | `server/room.js` | `handleRoleChangeRequest` (socket), `setClientRole` (REST/API-key), `_applyRoleChange` (shared core), `_persistRole` |
| Role assignment via REST | `server/api.js` | `POST /api/rooms/:code/clients/:clientId/role` |
| Role assignment in web client | `fates-edge-web-client/js/features/vtt/vtt-core.js`, `js/core/websocket.js` | `renderLocalPresence()` (picker UI, GM-only), `changeRole()` (sends `role_change_request`) |
| GM seat request/approve | `server/room.js` | `handleGmRequest`, `handleGmApproval` |
| Permission checks | `server/security.js` | `isGmLike`, `canManageGmSeat`, `isSpectator`, `checkEventPermission`, `SPECTATOR_READ_EVENTS` |
| **Not** a role-change path (display metadata only) | `server/ws-handlers.js` | `presence` case / `sendEvent`-relayed `type: 'presence'` branch |
| Character edit authorization | `server/room.js` | `canEditCharacter` |
| Character claim/release (API) | `server/api.js` | `claim-character` routes |
| Character claim/release (sockets) | `server/socketio-handlers.js`, `server/ws-handlers.js` | `claim-character` / `release-character` handlers |
| Sharing sheets at the table | `server/room.js`, both socket handlers | `shareCharacters`, `character-share` |
| Persistent role/claim storage | `server/storage.js` | `setMemberRole`, `setCharacterClaim`, `deleteCharacterClaim` |
