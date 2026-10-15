// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title IAuditRecordLedger
/// @notice Interface untuk ledger catatan audit (status dan revocation)
interface IAuditRecordLedger {
    // ═══════════════════════════════════════════════════════════════
    //                          ERRORS
    // ═══════════════════════════════════════════════════════════════
    error ARL_RecordAlreadyExists(bytes32 auditId);
    error ARL_RecordNotFound(bytes32 auditId);
    error ARL_AlreadyRevoked(bytes32 auditId);
    error ARL_Unauthorized();
    error ARL_ZeroAuditId();
    error ARL_Paused();
    error ARL_EmptyBatch();
    error ARL_BatchTooLarge(uint256 size, uint256 max);
    error ARL_ZeroHash();
    error ARL_InvalidReason();

    // ═══════════════════════════════════════════════════════════════
    //                          ENUMS
    // ═══════════════════════════════════════════════════════════════
    enum AuditStatus {
        NON_EXISTENT,   // 0 — default, belum pernah dicatat
        ACTIVE_VALID,   // 1 — catatan aktif dan valid
        REVOKED         // 2 — catatan telah dicabut
    }

    // ═══════════════════════════════════════════════════════════════
    //                          STRUCTS
    // ═══════════════════════════════════════════════════════════════
    struct AuditRecord {
        AuditStatus status;
        uint64 recordedAt;          // timestamp saat dicatat
        uint64 revokedAt;           // timestamp saat dicabut (0 jika aktif)
        bytes32 userHash;           // hash pseudonim pengguna
        bytes32 dataHash;           // hash dari data yang diverifikasi
        address recordedBy;         // alamat worker yang mencatat
        string revocationReason;    // alasan pencabutan
    }

    // ═══════════════════════════════════════════════════════════════
    //                          EVENTS
    // ═══════════════════════════════════════════════════════════════
    event AuditRecordCreated(
        bytes32 indexed auditId,
        bytes32 indexed userHash,
        bytes32 dataHash,
        address indexed recordedBy,
        uint64 recordedAt
    );

    event AuditRecordRevoked(
        bytes32 indexed auditId,
        bytes32 indexed userHash,
        address indexed revokedBy,
        string reason,
        uint64 revokedAt
    );

    event AuditRecordBatchRevoked(
        bytes32[] auditIds,
        address indexed revokedBy,
        string reason,
        uint64 revokedAt
    );

    // ═══════════════════════════════════════════════════════════════
    //                       VIEW FUNCTIONS
    // ═══════════════════════════════════════════════════════════════
    function getRecord(bytes32 auditId) external view returns (AuditRecord memory);
    function getStatus(bytes32 auditId) external view returns (AuditStatus);
    function recordExists(bytes32 auditId) external view returns (bool);
    function totalRecords() external view returns (uint256);

    // ═══════════════════════════════════════════════════════════════
    //                     MUTATIVE FUNCTIONS
    // ═══════════════════════════════════════════════════════════════
    function createRecord(
        bytes32 auditId,
        bytes32 userHash,
        bytes32 dataHash,
        address recordedBy
    ) external;

    function revokeRecord(bytes32 auditId, string calldata reason) external;
    function batchRevokeRecords(bytes32[] calldata auditIds, string calldata reason) external;
}
