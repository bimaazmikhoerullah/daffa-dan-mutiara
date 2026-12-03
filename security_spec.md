# Security Specification — Konfirmasi Kehadiran & Doa Restu

## 1. Data Invariants
1. Every document in `/wishes/{wishId}` represents a permanent, append-only guest RSVP and blessing wish.
2. Document IDs (`wishId`) must be bounded (`<= 128` chars) and alphanumeric/hyphen/underscore only (`^[a-zA-Z0-9_\-]+$`).
3. Every wish document must contain strictly `['name', 'status', 'message', 'createdAt']` with zero extra/ghost fields.
4. `name` must be a trimmed string between 2 and 80 characters.
5. `status` must belong strictly to `['Hadir', 'Tidak Hadir', 'Ragu-ragu']`.
6. `message` must be a trimmed string between 3 and 500 characters.
7. `createdAt` must equal the Firestore server timestamp (`request.time`) — client-forged timestamps are rejected.
8. Wishes are permanent: all `update` and `delete` operations are denied (`if false`).
9. List queries are capped (`request.query.limit != null && request.query.limit <= 200`) to prevent unbounded full-collection scraping.

## 2. The "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. **Ghost Field Injection**: `{ name: "Dimas", status: "Hadir", message: "Selamat ya!", createdAt: serverTimestamp(), isAdmin: true }`
2. **Oversized Name (> 80 chars)**: `{ name: "A".repeat(81), status: "Hadir", message: "Selamat!", createdAt: serverTimestamp() }`
3. **Empty / Whitespace-Only Name**: `{ name: "   ", status: "Hadir", message: "Selamat!", createdAt: serverTimestamp() }`
4. **Too-Short Name (< 2 chars)**: `{ name: "A", status: "Hadir", message: "Selamat!", createdAt: serverTimestamp() }`
5. **Invalid Status Enum**: `{ name: "Dimas", status: "VIP", message: "Selamat!", createdAt: serverTimestamp() }`
6. **Oversized Message (> 500 chars)**: `{ name: "Dimas", status: "Hadir", message: "B".repeat(501), createdAt: serverTimestamp() }`
7. **Empty / Whitespace-Only Message**: `{ name: "Dimas", status: "Hadir", message: "   ", createdAt: serverTimestamp() }`
8. **Missing Required Field (`message`)**: `{ name: "Dimas", status: "Hadir", createdAt: serverTimestamp() }`
9. **Client-Forged Timestamp**: `{ name: "Dimas", status: "Hadir", message: "Selamat!", createdAt: "2020-01-01T00:00:00Z" }`
10. **Invalid Document ID Poisoning**: Creating `/wishes/${"x".repeat(200)}` or `/wishes/bad.id!`.
11. **Unauthorized Update Attempt**: Updating `message` or `status` on an existing `/wishes/{wishId}` document.
12. **Unauthorized Delete Attempt**: Deleting any existing `/wishes/{wishId}` document.
